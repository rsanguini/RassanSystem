// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, truncateSync, readdirSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abrirBanco, migrar, BancoIlegivel } from '@/main/banco'

const hash = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex')

let dir: string
let caminho: string
let chave: Buffer

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rassan-banco-'))
  caminho = join(dir, 'rassan.db')
  chave = randomBytes(32)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const novoCliente = (db: ReturnType<typeof abrirBanco>, nome = 'Maria') =>
  Number(db.prepare(`INSERT INTO clientes (nome, tipo, criado_em) VALUES (?, 'pessoa', '2026-12-20')`).run(nome).lastInsertRowid)

describe('abrirBanco', () => {
  it('reabre com a mesma chave e mantém os dados', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    novoCliente(db, 'Maria')
    db.close()
    const db2 = abrirBanco(caminho, chave)
    expect(db2.prepare('SELECT nome FROM clientes').pluck().get()).toBe('Maria')
    db2.close()
  })

  it('chave diferente lança BancoIlegivel', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    db.close()
    expect(() => abrirBanco(caminho, randomBytes(32))).toThrow(BancoIlegivel)
    expect(() => abrirBanco(caminho, randomBytes(32))).toThrow('Não foi possível abrir os dados. Restaure um backup em Configurações.')
  })

  it('arquivo truncado lança BancoIlegivel sem alterar o arquivo', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    for (let i = 0; i < 50; i++) novoCliente(db, 'Cliente ' + i)
    db.close()
    truncateSync(caminho, 2000)
    const antes = hash(caminho)
    const arquivosAntes = readdirSync(dir).sort()
    expect(() => abrirBanco(caminho, chave)).toThrow(BancoIlegivel)
    expect(hash(caminho)).toBe(antes)
    expect(readdirSync(dir).sort()).toEqual(arquivosAntes)
  })

  it('arquivo de lixo lança BancoIlegivel sem alterar o arquivo', () => {
    writeFileSync(caminho, randomBytes(5000))
    const antes = hash(caminho)
    expect(() => abrirBanco(caminho, chave)).toThrow(BancoIlegivel)
    expect(hash(caminho)).toBe(antes)
    expect(readdirSync(dir)).toEqual(['rassan.db'])
  })

  it('chave errada não altera o arquivo', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    db.close()
    const antes = hash(caminho)
    expect(() => abrirBanco(caminho, randomBytes(32))).toThrow(BancoIlegivel)
    expect(hash(caminho)).toBe(antes)
  })

  it('o arquivo em disco não contém texto legível', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    novoCliente(db, 'Zuleide Sigilosa Pereira')
    db.pragma('wal_checkpoint(TRUNCATE)')
    db.close()
    const bytes = readFileSync(caminho)
    expect(bytes.includes(Buffer.from('Zuleide Sigilosa'))).toBe(false)
    expect(bytes.includes(Buffer.from('SQLite format'))).toBe(false)
  })

  it('rejeita chave que não tem 32 bytes', () => {
    expect(() => abrirBanco(caminho, Buffer.alloc(16))).toThrow(/32/)
  })
})

describe('migrar', () => {
  it('é idempotente e define user_version', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    novoCliente(db)
    migrar(db)
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    expect(db.prepare('SELECT COUNT(*) FROM clientes').pluck().get()).toBe(1)
    const tabelas = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).pluck().all()
    for (const t of ['clientes', 'contratos', 'beneficiarios', 'cotacoes', 'documentos', 'sinistros', 'historico'])
      expect(tabelas).toContain(t)
    db.close()
  })
})

describe('esquema', () => {
  const contrato = (db: ReturnType<typeof abrirBanco>, clienteId: number, produto: string) =>
    db.prepare(
      `INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, criado_em) VALUES (?, ?, 'Porto', '2026-01-01', '2027-01-01', '2026-12-20')`
    ).run(clienteId, produto)

  it('aplica chave estrangeira', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    expect(() => contrato(db, 999, 'automovel')).toThrow(/FOREIGN KEY/)
    db.close()
  })

  it('CHECK rejeita produto inválido e aceita válido; padrão de renovação', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    const id = novoCliente(db)
    expect(() => contrato(db, id, 'barco')).toThrow(/CHECK/)
    contrato(db, id, 'risco_engenharia')
    const c = db.prepare('SELECT situacao, situacao_renovacao, renovado_de FROM contratos').get()
    expect(c).toEqual({ situacao: 'ativo', situacao_renovacao: 'sem_contato', renovado_de: null })
    db.close()
  })

  it('caminho_relativo de documentos é único', () => {
    const db = abrirBanco(caminho, chave)
    migrar(db)
    const id = novoCliente(db)
    const ins = () =>
      db.prepare(`INSERT INTO documentos (cliente_id, tipo, caminho_relativo, nome_original, criado_em) VALUES (?, 'apolice', 'a/b.pdf', 'b.pdf', '2026-12-20')`).run(id)
    ins()
    expect(() => ins()).toThrow(/UNIQUE/)
    db.close()
  })
})
