'use strict'
/**
 * Confere, sem rede, que o programa não fala com a internet:
 *   - src/: nada de fetch, XMLHttpRequest, WebSocket, módulos de rede, @import remoto;
 *   - out/ (resultado de "npm run build"): nenhum endereço http(s)/ws(s) fora de uma lista mínima;
 *   - index.html (src e out): sem script/estilo/fonte remotos e com CSP que proíbe origens remotas.
 * Uso: node scripts/check-offline.cjs   (ou npm run check:offline). Sai com código 1 se achar algo.
 * A lógica fica em funções exportadas; tests/main/offline.test.ts as chama com exemplos.
 */
const { existsSync, readdirSync, readFileSync, statSync } = require('node:fs')
const { join, extname, relative } = require('node:path')

/**
 * Endereços aceitos. Só estes, e cada um com o motivo:
 *  - www.w3.org: URIs de "namespace" (SVG, XLink, MathML, XML) que o React usa como texto, nunca como requisição.
 *  - react.dev/errors: texto da mensagem de erro do React em produção ("Minified React error"); só é impresso.
 */
const PERMITIDOS_PACOTE = [
  { host: 'www.w3.org', caminho: '/' },
  { host: 'react.dev', caminho: '/errors' }
]
/** No código-fonte também vale localhost (comentários/documentação de desenvolvimento). */
const PERMITIDOS_FONTE = [...PERMITIDOS_PACOTE, { host: 'localhost', caminho: '/' }, { host: '127.0.0.1', caminho: '/' }]

const RE_URL = /\b(?:https?|wss?|ftp):\/\/([^\s"'`)<>\\/:?#]+)(?::\d+)?(\/[^\s"'`)<>\\?#]*)?/gi

/** Padrões proibidos no código-fonte (src). Cada um com a mensagem em português. */
const REGRAS_FONTE = [
  [/\bfetch\s*\(/, 'chamada fetch( (acesso à rede)'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest (acesso à rede)'],
  [/\bWebSocket\b/, 'WebSocket (acesso à rede)'],
  [/\bEventSource\b/, 'EventSource (acesso à rede)'],
  [/\bsendBeacon\b/, 'sendBeacon (acesso à rede)'],
  [/\bnet\.(?:request|fetch)\s*\(/, 'net.request/net.fetch do Electron (acesso à rede)'],
  [/\bshell\.openExternal\b/, 'shell.openExternal (abriria o navegador na internet)'],
  [/\b(?:from|require\()\s*\(?\s*['"](?:node:)?(?:https?|net|tls|dns|dgram|http2)['"]/, 'módulo de rede do Node (http, https, net, tls, dns...)']
]
const RE_IMPORT_REMOTO = /@import\s+(?:url\(\s*)?['"]?(?:https?:)?\/\//i

const hostPermitido = (host, caminho, lista) =>
  lista.some((p) => p.host === host.toLowerCase() && (caminho || '/').startsWith(p.caminho))

/** Endereços remotos em um texto qualquer. `permitidos` é uma das listas acima. */
function acharUrlsRemotas(nome, texto, permitidos = PERMITIDOS_PACOTE) {
  const achados = []
  for (const m of texto.matchAll(RE_URL)) {
    if (!hostPermitido(m[1], m[2], permitidos)) achados.push(`${nome}: endereço remoto ${m[0]}`)
  }
  if (RE_IMPORT_REMOTO.test(texto)) achados.push(`${nome}: @import remoto`)
  return achados
}

/** Regras de código (fetch, XMLHttpRequest, WebSocket...) em um arquivo de src. */
function acharChamadasDeRede(nome, texto) {
  const semComentarios = texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  return REGRAS_FONTE.filter(([re]) => re.test(semComentarios)).map(([, msg]) => `${nome}: ${msg}`)
}

/** <script src>, <link href>, <img src>... apontando para fora. */
function acharRecursosRemotosHtml(nome, html) {
  const achados = []
  for (const m of html.matchAll(/<(script|link|img|iframe|source|audio|video|embed|object)\b[^>]*?\b(?:src|href|data)\s*=\s*["']\s*((?:[a-z][a-z0-9+.-]*:)?\/\/[^"']*)["']/gi)) {
    achados.push(`${nome}: <${m[1].toLowerCase()}> aponta para fora (${m[2]})`)
  }
  return achados
}

/**
 * CSP do index.html: tem de existir, ter default-src 'self' e não liberar nenhuma origem remota.
 * connect-src, se existir, só pode ser 'none' ou 'self'. Em produção, sem 'unsafe-eval' nem script inline.
 */
function verificarCsp(nome, html) {
  const m = html.match(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*content=(["'])(.*?)\1/i)
  if (!m) return [`${nome}: sem Content-Security-Policy no index.html`]
  const diretivas = new Map()
  for (const parte of m[2].split(';').map((s) => s.trim()).filter(Boolean)) {
    const [nomeDiretiva, ...valores] = parte.split(/\s+/)
    diretivas.set(nomeDiretiva.toLowerCase(), valores)
  }
  const achados = []
  if (!(diretivas.get('default-src') ?? []).includes("'self'")) achados.push(`${nome}: CSP sem default-src 'self'`)
  for (const [d, valores] of diretivas) {
    for (const v of valores) {
      if (/^(?:https?|wss?|ftp):/i.test(v) || v === '*' || v.startsWith('*.') || /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(v)) {
        achados.push(`${nome}: CSP libera origem remota em ${d}: ${v}`)
      }
    }
  }
  const conexao = diretivas.get('connect-src')
  if (conexao && !conexao.every((v) => v === "'none'" || v === "'self'")) {
    achados.push(`${nome}: connect-src deve ser 'none' ou 'self' (achei ${conexao.join(' ')})`)
  }
  for (const d of ['script-src', 'default-src']) {
    const v = diretivas.get(d) ?? []
    if (v.includes("'unsafe-eval'") || v.includes("'unsafe-inline'")) achados.push(`${nome}: CSP ${d} permite ${v.filter((x) => x.startsWith("'unsafe")).join(' ')}`)
  }
  return achados
}

function* arquivos(pasta) {
  for (const e of readdirSync(pasta, { withFileTypes: true })) {
    const c = join(pasta, e.name)
    if (e.isDirectory()) yield* arquivos(c)
    else yield c
  }
}

const EXT_TEXTO = new Set(['.js', '.cjs', '.mjs', '.css', '.html', '.ts', '.tsx', '.json', '.sql', '.svg'])
const EXT_CODIGO = new Set(['.ts', '.tsx', '.js', '.cjs', '.mjs'])

/** Roda tudo contra uma raiz de projeto (a pasta app/). Devolve a lista de problemas (vazia = tudo certo). */
function verificar(raiz, { exigirOut = true } = {}) {
  const achados = []
  const src = join(raiz, 'src')
  if (existsSync(src)) {
    for (const f of arquivos(src)) {
      const ext = extname(f)
      if (!EXT_TEXTO.has(ext)) continue
      const nome = relative(raiz, f)
      const texto = readFileSync(f, 'utf8')
      achados.push(...acharUrlsRemotas(nome, texto, PERMITIDOS_FONTE))
      if (EXT_CODIGO.has(ext)) achados.push(...acharChamadasDeRede(nome, texto))
      if (ext === '.html') achados.push(...acharRecursosRemotosHtml(nome, texto), ...verificarCsp(nome, texto))
    }
  }
  const out = join(raiz, 'out')
  if (existsSync(out)) {
    for (const f of arquivos(out)) {
      const ext = extname(f)
      if (!EXT_TEXTO.has(ext) || statSync(f).size > 20 * 1024 * 1024) continue
      const nome = relative(raiz, f)
      const texto = readFileSync(f, 'utf8')
      achados.push(...acharUrlsRemotas(nome, texto))
      if (ext === '.html') achados.push(...acharRecursosRemotosHtml(nome, texto), ...verificarCsp(nome, texto))
    }
    if (!existsSync(join(out, 'renderer', 'index.html'))) achados.push('out/renderer/index.html não existe (rode "npm run build")')
  } else if (exigirOut) {
    achados.push('pasta out/ não existe: rode "npm run build" antes de "npm run check:offline"')
  }
  return achados
}

module.exports = {
  PERMITIDOS_PACOTE, PERMITIDOS_FONTE, acharUrlsRemotas, acharChamadasDeRede, acharRecursosRemotosHtml, verificarCsp, verificar
}

if (require.main === module) {
  const raiz = join(__dirname, '..')
  const achados = verificar(raiz)
  if (achados.length) {
    console.error(`FALHOU: ${achados.length} problema(s) de rede:`)
    for (const a of achados) console.error(`  - ${a}`)
    process.exit(1)
  }
  console.log('OK: nenhum endereço remoto, nenhuma chamada de rede e CSP sem origens remotas (src/ e out/).')
}
