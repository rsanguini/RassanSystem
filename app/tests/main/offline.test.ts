// @vitest-environment node
/**
 * Verificação "sem internet": a mesma lógica de scripts/check-offline.cjs (usada por `npm run check:offline`),
 * testada com exemplos que DEVEM falhar e outros que DEVEM passar, mais o código e o build reais.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { afterEach, describe, expect, it } from 'vitest'

const req = createRequire(import.meta.url)
type Achar = (nome: string, texto: string, permitidos?: unknown) => string[]
const {
  acharUrlsRemotas, acharChamadasDeRede, acharRecursosRemotosHtml, verificarCsp, verificar, PERMITIDOS_FONTE
} = req('../../scripts/check-offline.cjs') as {
  acharUrlsRemotas: Achar
  acharChamadasDeRede: Achar
  acharRecursosRemotosHtml: Achar
  verificarCsp: Achar
  verificar: (raiz: string, o?: { exigirOut?: boolean }) => string[]
  PERMITIDOS_FONTE: unknown
}

const CSP_OK = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'" />`

describe('endereços remotos', () => {
  it('aceita só os textos inofensivos da lista', () => {
    const ok = 'a="http://www.w3.org/2000/svg" b="https://react.dev/errors/418?x=1" c="http://www.w3.org/1999/xlink"'
    expect(acharUrlsRemotas('x.js', ok)).toEqual([])
  })
  it('acusa CDN, fonte do Google, outros hosts e ws://', () => {
    for (const t of [
      'https://cdn.jsdelivr.net/npm/x.js', 'url(https://fonts.gstatic.com/a.woff2)', 'http://example.com',
      'wss://api.exemplo.com/socket', 'https://react.dev.evil.com/errors/1', 'https://react.dev/outra'
    ]) expect(acharUrlsRemotas('x.js', t), t).toHaveLength(1)
  })
  it('localhost só é aceito no código-fonte, não no pacote', () => {
    expect(acharUrlsRemotas('a.ts', '// http://localhost:5173', PERMITIDOS_FONTE)).toEqual([])
    expect(acharUrlsRemotas('a.js', 'http://localhost:5173')).toHaveLength(1)
  })
  it('acusa @import remoto em CSS', () => {
    expect(acharUrlsRemotas('a.css', `@import url('https://fonts.googleapis.com/css?family=Inter');`).length).toBeGreaterThan(0)
    expect(acharUrlsRemotas('a.css', `@import '@fontsource/inter/400.css';`)).toEqual([])
  })
})

describe('chamadas de rede no código', () => {
  it.each([
    ['fetch(', "const r = await fetch('/x')"],
    ['XMLHttpRequest', 'new XMLHttpRequest()'],
    ['WebSocket', 'const s = new WebSocket(u)'],
    ['módulo http', "import https from 'node:https'"],
    ['require net', "const n = require('net')"],
    ['openExternal', 'shell.openExternal(u)'],
    ['net.fetch', 'net.fetch(u)']
  ])('acusa %s', (_n, codigo) => {
    expect(acharChamadasDeRede('a.ts', codigo).length).toBeGreaterThan(0)
  })
  it('não acusa comentário, nem nomes parecidos', () => {
    expect(acharChamadasDeRede('a.ts', "// nunca usar fetch(\n/* XMLHttpRequest */\nconst buscarFetchado = 1; import { net } from './net'")).toEqual([])
  })
})

describe('index.html', () => {
  it('acusa script, estilo e fonte remotos (inclusive //cdn)', () => {
    const html = `<script src="https://cdn.x.com/a.js"></script><link rel="stylesheet" href="//fonts.googleapis.com/css">`
    expect(acharRecursosRemotosHtml('i.html', html)).toHaveLength(2)
    expect(acharRecursosRemotosHtml('i.html', '<script type="module" src="./assets/a.js"></script><link href="./a.css">')).toEqual([])
  })
  it('CSP boa passa', () => expect(verificarCsp('i.html', CSP_OK)).toEqual([]))
  it('CSP com connect-src self/none passa', () => {
    expect(verificarCsp('i.html', CSP_OK.replace("font-src 'self'", "connect-src 'self'"))).toEqual([])
    expect(verificarCsp('i.html', CSP_OK.replace("font-src 'self'", "connect-src 'none'"))).toEqual([])
  })
  it.each([
    ['sem CSP', '<html></html>'],
    ['sem default-src', CSP_OK.replace("default-src 'self'; ", '')],
    ['origem https', CSP_OK.replace("font-src 'self'", "font-src 'self' https://fonts.gstatic.com")],
    ['host solto', CSP_OK.replace("img-src 'self' data:", "img-src cdn.exemplo.com")],
    ['curinga', CSP_OK.replace("font-src 'self'", 'font-src *')],
    ['connect-src aberto', CSP_OK.replace("font-src 'self'", "connect-src 'self' ws://localhost:*")],
    ['unsafe-eval', CSP_OK.replace("font-src 'self'", "script-src 'self' 'unsafe-eval'")]
  ])('CSP ruim: %s', (_n, html) => {
    expect(verificarCsp('i.html', html).length).toBeGreaterThan(0)
  })
})

describe('verificar(raiz) com pastas de exemplo', () => {
  let raiz = ''
  afterEach(() => rmSync(raiz, { recursive: true, force: true }))
  const montar = (arquivos: Record<string, string>) => {
    raiz = mkdtempSync(join(tmpdir(), 'rassan-offline-'))
    for (const [nome, conteudo] of Object.entries(arquivos)) {
      const caminho = join(raiz, nome)
      mkdirSync(join(caminho, '..'), { recursive: true })
      writeFileSync(caminho, conteudo)
    }
    return raiz
  }
  const html = `<!doctype html><head>${CSP_OK}</head><body><script type="module" src="./a.js"></script></body>`

  it('projeto limpo passa', () => {
    expect(verificar(montar({ 'out/renderer/index.html': html, 'out/renderer/a.js': 'x="http://www.w3.org/2000/svg"', 'src/a.ts': 'export const a = 1' }))).toEqual([])
  })
  it('acha CDN no bundle, fetch no código e CSP aberta', () => {
    const r = verificar(montar({
      'out/renderer/index.html': html.replace("font-src 'self'", "font-src https://f.com"),
      'out/renderer/a.js': 'import("https://cdn.example.com/x.js")',
      'src/a.ts': "fetch('/api')"
    }))
    expect(r.join('\n')).toMatch(/cdn\.example\.com/)
    expect(r.join('\n')).toMatch(/fetch/)
    expect(r.join('\n')).toMatch(/CSP libera origem remota/)
  })
  it('sem out/ avisa que falta o build', () => {
    expect(verificar(montar({ 'src/a.ts': 'export {}' })).join('\n')).toMatch(/npm run build/)
  })
})

describe('projeto real', () => {
  const app = resolve(__dirname, '../..')
  it('src/ não tem chamadas de rede nem endereços remotos', () => {
    expect(verificar(app, { exigirOut: false }).filter((a: string) => a.startsWith('src'))).toEqual([])
  })
  // o build não é gerado aqui: `npm run build` antes. Sem out/, o teste avisa e é pulado.
  const temBuild = existsSync(join(app, 'out', 'renderer', 'index.html'))
  if (!temBuild) console.warn('[offline] out/ ausente: rode "npm run build" para verificar o pacote. Teste do build pulado.')
  it.skipIf(!temBuild)('out/ (build) não tem endereços remotos e a CSP proíbe origens remotas', () => {
    expect(verificar(app)).toEqual([])
  })
})
