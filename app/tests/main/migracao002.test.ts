// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import inicial from '@/main/migracoes/001_inicial.sql?raw'
import { abrirBanco, migrar, VERSAO_ATUAL } from '@/main/banco'
import { copiarAntesDaMigracao, verificarCopia } from '@/main/backup'
import { criarServicoAcesso } from '@/main/acesso'
import { criarChaves } from '@/main/cripto'

let raiz: string
let dados: string
let backups: string
let chave: Buffer

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'rassan-mig-'))
  dados = join(raiz, 'Dados')
  backups = join(raiz, 'Backups')
  chave = randomBytes(32)
})
afterEach(() => rmSync(raiz, { recursive: true, force: true }))

/** Banco na versão 1 (como o programa antigo deixou), com clientes, contratos e beneficiários. */
function bancoV1(caminho: string, k = chave) {
  const db = abrirBanco(caminho, k, { criar: true })
  db.exec(inicial)
  db.pragma('user_version = 1')
  const cli = (nome: string) =>
    Number(db.prepare(`INSERT INTO clientes (nome, tipo, criado_em) VALUES (?, 'empresa', '2026-01-10')`).run(nome).lastInsertRowid)
  const a = cli('Padaria Pão Quente')
  const b = cli('Oficina Zé')
  const ctr = Number(db.prepare(
    `INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, premio, campos_produto, criado_em)
     VALUES (?, 'convenios_saude', 'Amil', '2026-03-01', '2027-03-01', 1890.5, ?, '2026-03-01')`
  ).run(a, JSON.stringify({ tipo_plano: 'empresarial', aniversario: '2026-03-01' })).lastInsertRowid)
  db.prepare(`INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, criado_em)
              VALUES (?, 'automovel', 'Porto', '', '2027-05-01', '2026-05-01')`).run(b)
  for (const [nome, par, ent, sai] of [['Ana', 'titular', '2026-03-01', null], ['Bia', 'dependente', '2026-03-01', '2026-09-30']]) {
    db.prepare('INSERT INTO beneficiarios (contrato_id, nome, parentesco, entrada, saida) VALUES (?, ?, ?, ?, ?)').run(ctr, nome, par, ent, sai)
  }
  db.prepare(`INSERT INTO historico (entidade, entidade_id, evento, em) VALUES ('contrato', ?, 'criado', '2026-03-01')`).run(ctr)
  return db
}

const instantaneo = (db: ReturnType<typeof abrirBanco>) => ({
  clientes: db.prepare('SELECT id, nome, tipo FROM clientes ORDER BY id').all(),
  contratos: db.prepare('SELECT id, cliente_id, produto, seguradora, premio, campos_produto FROM contratos ORDER BY id').all(),
  beneficiarios: db.prepare('SELECT id, contrato_id, nome, parentesco, entrada, saida FROM beneficiarios ORDER BY id').all(),
  historico: db.prepare('SELECT * FROM historico ORDER BY id').all()
})

describe('migração 002 (plano de saúde)', () => {
  it('versão 1 com dados → versão atual: tudo intacto e valor_mensal NULL', () => {
    const db = bancoV1(join(raiz, 'rassan.db'))
    const antes = instantaneo(db)
    migrar(db)
    expect(db.pragma('user_version', { simple: true })).toBe(VERSAO_ATUAL)
    expect(VERSAO_ATUAL).toBeGreaterThanOrEqual(2)
    expect(instantaneo(db)).toEqual(antes)
    const cols = (db.prepare('PRAGMA table_info(beneficiarios)').all() as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('valor_mensal')
    expect(db.prepare('SELECT COUNT(*) n FROM beneficiarios WHERE valor_mensal IS NOT NULL').get()).toEqual({ n: 0 })
    db.close()
  })

  it('rodar de novo não faz nada (idempotente pelo user_version)', () => {
    const db = bancoV1(join(raiz, 'rassan.db'))
    migrar(db)
    db.prepare('UPDATE beneficiarios SET valor_mensal = 450.25 WHERE nome = ?').run('Ana')
    let chamadas = 0
    migrar(db, { antes: () => { chamadas++ } })
    expect(chamadas).toBe(0)
    expect(db.prepare('SELECT valor_mensal v FROM beneficiarios WHERE nome = ?').get('Ana')).toEqual({ v: 450.25 })
    db.close()
  })

  it('banco novo (versão 0) não pede cópia antes', () => {
    const db = abrirBanco(join(raiz, 'novo.db'), chave, { criar: true })
    let chamadas = 0
    migrar(db, { antes: () => { chamadas++ } })
    expect(chamadas).toBe(0)
    expect(db.pragma('user_version', { simple: true })).toBe(VERSAO_ATUAL)
    db.close()
  })

  it('banco existente: chama a cópia antes, com as versões de e para', () => {
    const db = bancoV1(join(raiz, 'rassan.db'))
    const vistos: [number, number][] = []
    migrar(db, { antes: (de, para) => { vistos.push([de, para]); expect(db.pragma('user_version', { simple: true })).toBe(1) } })
    expect(vistos).toEqual([[1, VERSAO_ATUAL]])
    db.close()
  })

  it('se a cópia falha, a migração não é aplicada e os dados ficam como estavam', () => {
    const db = bancoV1(join(raiz, 'rassan.db'))
    const antes = instantaneo(db)
    expect(() => migrar(db, { antes: () => { throw new Error('disco cheio') } })).toThrow('disco cheio')
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    const cols = (db.prepare('PRAGMA table_info(beneficiarios)').all() as { name: string }[]).map((c) => c.name)
    expect(cols).not.toContain('valor_mensal')
    expect(instantaneo(db)).toEqual(antes)
    db.close()
  })

  it('erro no meio da migração desfaz tudo (transação)', () => {
    const db = bancoV1(join(raiz, 'rassan.db'))
    db.exec('ALTER TABLE beneficiarios ADD COLUMN valor_mensal REAL') // força a 002 a falhar (coluna repetida)
    expect(() => migrar(db)).toThrow()
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    db.close()
  })
})

describe('copiarAntesDaMigracao', () => {
  it('grava cópia criptografada conferida e chaves.json em Backups/antes-da-migracao-…', () => {
    const db = bancoV1(join(raiz, 'rassan.db'))
    const chavesVivo = join(raiz, 'chaves.json')
    writeFileSync(chavesVivo, '{"versao":1}')
    const pasta = copiarAntesDaMigracao({ db, chaveMestra: chave, raizDados: raiz, pastaBackups: backups, agora: '2026-12-21T09:05', de: 1, para: 2 })
    expect(pasta).toBe(join(backups, 'antes-da-migracao-v1-para-v2-2026-12-21-0905'))
    expect(readdirSync(pasta).sort()).toEqual(['chaves.json', 'rassan.db'])
    expect(verificarCopia(join(pasta, 'rassan.db'), chave)).toBe(true)
    expect(readFileSync(join(pasta, 'chaves.json'), 'utf8')).toBe('{"versao":1}')
    const copia = abrirBanco(join(pasta, 'rassan.db'), chave)
    expect(copia.prepare('SELECT COUNT(*) n FROM beneficiarios').get()).toEqual({ n: 2 })
    copia.close()
    // segunda cópia no mesmo minuto não sobrescreve a primeira
    const outra = copiarAntesDaMigracao({ db, chaveMestra: chave, raizDados: raiz, pastaBackups: backups, agora: '2026-12-21T09:05', de: 1, para: 2 })
    expect(outra).not.toBe(pasta)
    db.close()
  })

  it('cópia que não confere falha e não deixa .tmp', () => {
    const db = bancoV1(join(raiz, 'rassan.db'))
    expect(() => copiarAntesDaMigracao({
      db, chaveMestra: chave, raizDados: raiz, pastaBackups: backups, agora: '2026-12-21T09:05', de: 1, para: 2,
      copiarBanco: (_db, destino) => writeFileSync(destino, randomBytes(4096))
    })).toThrow(/cópia de segurança/)
    const restos = existsSync(backups) ? readdirSync(backups, { recursive: true }) : []
    expect(restos.filter((n) => String(n).endsWith('.tmp'))).toEqual([])
    expect(restos.filter((n) => String(n).endsWith('rassan.db'))).toEqual([])
    db.close()
  })
})

describe('entrar com banco antigo', () => {
  async function prepararV1() {
    const { chaveMestra, arquivo } = criarChaves('senha-bem-forte')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(dados, { recursive: true })
    writeFileSync(join(dados, 'chaves.json'), JSON.stringify(arquivo))
    bancoV1(join(dados, 'rassan.db'), chaveMestra).close()
    return chaveMestra
  }

  it('faz a cópia conferida antes e depois migra', async () => {
    const k = await prepararV1()
    const acesso = criarServicoAcesso(dados, { pastaBackups: backups, agora: () => '2026-12-21T08:00' })
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
    const pastas = readdirSync(backups)
    expect(pastas).toEqual([`antes-da-migracao-v1-para-v${VERSAO_ATUAL}-2026-12-21-0800`])
    const copia = join(backups, pastas[0], 'rassan.db')
    expect(verificarCopia(copia, k)).toBe(true)
    const velho = abrirBanco(copia, k)
    expect(velho.pragma('user_version', { simple: true })).toBe(1)
    velho.close()
    const db = acesso.obterDb()
    expect(db.pragma('user_version', { simple: true })).toBe(VERSAO_ATUAL)
    expect(db.prepare('SELECT COUNT(*) n FROM clientes').get()).toEqual({ n: 2 })
    acesso.fechar()
    // segunda entrada: já migrado, nenhuma cópia nova
    const de_novo = criarServicoAcesso(dados, { pastaBackups: backups, agora: () => '2026-12-21T08:30' })
    expect(await de_novo.entrar('senha-bem-forte')).toEqual({ ok: true })
    expect(readdirSync(backups)).toHaveLength(1)
    de_novo.fechar()
  })

  it('se a cópia antes da migração falha: não entra, banco continua na versão 1', async () => {
    const k = await prepararV1()
    writeFileSync(backups, 'não é pasta') // mkdir vai falhar
    const acesso = criarServicoAcesso(dados, { pastaBackups: backups, agora: () => '2026-12-21T08:00' })
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'atualizacao_falhou' })
    expect(acesso.aberto()).toBe(false)
    const db = abrirBanco(join(dados, 'rassan.db'), k)
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    expect(db.prepare('SELECT COUNT(*) n FROM beneficiarios').get()).toEqual({ n: 2 })
    db.close()
  })
})
