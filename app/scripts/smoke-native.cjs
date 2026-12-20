'use strict'
/**
 * Teste de fumaça do módulo nativo (SQLCipher): abre um banco criptografado temporário com chave,
 * grava e lê uma linha, confere que o arquivo NÃO começa com o cabeçalho "SQLite format 3" e que uma chave
 * errada não abre. Sai com código 1 e mensagem clara se algo falhar.
 *
 *   node scripts/smoke-native.cjs
 *   node scripts/smoke-native.cjs --packaged <pasta resources do programa empacotado>
 *
 * Com --packaged, o binário .node é carregado de <resources>/app.asar.unpacked/node_modules/... (o que o
 * instalador realmente leva), em vez do que está em node_modules. Para provar também o Electron 45, rode
 * este mesmo script com o executável empacotado:
 *   $env:ELECTRON_RUN_AS_NODE = '1'
 *   $p = Start-Process -FilePath '.\dist\win-unpacked\Sistema Rassan.exe' -ArgumentList 'scripts\smoke-native.cjs','--packaged','dist\win-unpacked\resources' -Wait -PassThru -RedirectStandardOutput saida.txt -RedirectStandardError erro.txt
 *   Get-Content saida.txt, erro.txt; $p.ExitCode   # tem de mostrar "OK: ..." e 0
 * (O .exe é um programa de janela: chamá-lo direto no PowerShell não espera nem mostra a saída, e pareceria passar.)
 * Mantém a mesma forma de chave de src/main/banco.ts: PRAGMA key = "x'<64 hex>'".
 */
const { randomBytes } = require('node:crypto')
const { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')

const MODULO = 'better-sqlite3-multiple-ciphers'
const CABECALHO_SQLITE = 'SQLite format 3\0'

/** Falha do teste: lançada (não process.exit) para a limpeza da pasta temporária sempre rodar. */
class Falha extends Error {
  constructor(mensagem, causa) {
    super(mensagem)
    this.causa = causa
  }
}

function falhar(mensagem, causa) {
  throw new Falha(mensagem, causa)
}

/** Erro esperado de chave errada: "file is not a database" / SQLITE_NOTADB. */
const ERRO_CHAVE_ERRADA = /not a database|NOTADB|not an encrypted/i

function lerArgumentos(argv) {
  const i = argv.indexOf('--packaged')
  if (i === -1) return { empacotado: null }
  const pasta = argv[i + 1]
  if (!pasta || pasta.startsWith('--')) falhar('--packaged precisa do caminho da pasta "resources" do programa empacotado.')
  return { empacotado: resolve(pasta) }
}

/** Caminho do .node dentro de app.asar.unpacked (o instalador só desempacota os arquivos .node). */
function acharNodeEmpacotado(resources) {
  const base = join(resources, 'app.asar.unpacked', 'node_modules', MODULO)
  if (!existsSync(base)) {
    falhar(`não existe ${base}. O asarUnpack não levou o módulo nativo para fora do app.asar.`)
  }
  const alvo = `${process.platform}-${process.arch}.node`
  const candidatos = []
  const andar = (p) => {
    for (const e of readdirSync(p, { withFileTypes: true })) {
      const c = join(p, e.name)
      if (e.isDirectory()) andar(c)
      else if (e.name.endsWith('.node')) candidatos.push(c)
    }
  }
  andar(base)
  const achado = candidatos.find((c) => c.endsWith(alvo)) ?? candidatos.find((c) => c.endsWith('better_sqlite3.node'))
  if (!achado) {
    falhar(`nenhum .node para ${process.platform}-${process.arch} em ${base} (encontrados: ${candidatos.join(', ') || 'nenhum'}).`)
  }
  return achado
}

function main() {
  const { empacotado } = lerArgumentos(process.argv.slice(2))
  let Database
  try {
    Database = require(MODULO)
  } catch (e) {
    falhar(`não foi possível carregar o módulo ${MODULO} (rode "npm ci" antes).`, e)
  }
  const opcoes = {}
  if (empacotado) {
    opcoes.nativeBinding = acharNodeEmpacotado(empacotado)
    console.log(`Binário nativo do pacote: ${opcoes.nativeBinding}`)
  }

  const pasta = mkdtempSync(join(tmpdir(), 'rassan-smoke-'))
  const arquivo = join(pasta, 'teste.db')
  const chave = randomBytes(32)
  const pragmaChave = (c) => `key = "x'${c.toString('hex')}'"`
  try {
    let db
    try {
      db = new Database(arquivo, opcoes)
      db.pragma(pragmaChave(chave))
      db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, texto TEXT)')
      db.prepare('INSERT INTO t (texto) VALUES (?)').run('Conceição – ação')
      const lido = db.prepare('SELECT texto FROM t WHERE id = 1').pluck().get()
      if (lido !== 'Conceição – ação') falhar(`leitura devolveu ${JSON.stringify(lido)} em vez do texto gravado.`)
      db.close()
    } catch (e) {
      try { db?.close() } catch { /* já falhou */ }
      if (e instanceof Falha) throw e
      falhar('não foi possível criar, gravar ou ler o banco criptografado.', e)
    }

    const inicio = readFileSync(arquivo).subarray(0, 16).toString('latin1')
    if (inicio === CABECALHO_SQLITE) falhar('o arquivo foi gravado SEM criptografia (cabeçalho "SQLite format 3" visível).')

    // reabre com a chave certa
    try {
      const db2 = new Database(arquivo, { ...opcoes, fileMustExist: true })
      db2.pragma(pragmaChave(chave))
      const n = db2.prepare('SELECT count(*) FROM t').pluck().get()
      db2.close()
      if (n !== 1) falhar(`ao reabrir, a tabela tem ${n} linhas em vez de 1.`)
    } catch (e) {
      if (e instanceof Falha) throw e
      falhar('não foi possível reabrir o banco com a chave correta.', e)
    }

    // chave errada tem de falhar, e com o erro esperado (não com qualquer erro)
    let db3
    try {
      db3 = new Database(arquivo, { ...opcoes, fileMustExist: true })
      db3.pragma(pragmaChave(randomBytes(32)))
      db3.prepare('SELECT count(*) FROM sqlite_master').get()
      falhar('o banco abriu com uma chave ERRADA: a criptografia não está valendo.')
    } catch (e) {
      if (e instanceof Falha) throw e
      const texto = `${e && e.code ? e.code + ' ' : ''}${e && e.message ? e.message : e}`
      if (!ERRO_CHAVE_ERRADA.test(texto)) falhar('chave errada deu um erro diferente do esperado ("file is not a database").', e)
    } finally {
      try { db3?.close() } catch { /* ignora */ }
    }

    console.log(
      `OK: ${process.platform}-${process.arch}, ${process.versions.electron ? `Electron ${process.versions.electron}` : `Node ${process.versions.node}`}` +
        `${empacotado ? ' (binário do pacote)' : ''}: banco criptografado criado, lido e protegido (cabeçalho não legível, chave errada recusada).`
    )
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
}

try {
  main()
} catch (e) {
  process.exitCode = 1
  if (e instanceof Falha) {
    console.error(`FALHOU: ${e.message}`)
    if (e.causa) console.error(`  causa: ${e.causa instanceof Error ? e.causa.message : e.causa}`)
  } else {
    console.error('FALHOU: erro inesperado no teste.')
    console.error(e)
  }
}
