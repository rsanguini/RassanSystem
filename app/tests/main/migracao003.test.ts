// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import inicial from '@/main/migracoes/001_inicial.sql?raw'
import saude from '@/main/migracoes/002_saude.sql?raw'
import { abrirBanco, migrar, VERSAO_ATUAL, type Db } from '@/main/banco'
import { verificarCopia } from '@/main/backup'
import { criarServicoAcesso } from '@/main/acesso'
import { criarChaves } from '@/main/cripto'
import { obterContrato } from '@/main/repos/contratos'
import { listarRenovaveis } from '@/main/repos/renovacoes'

let raiz: string
let dados: string
let backups: string
let chave: Buffer

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'rassan-mig3-'))
  dados = join(raiz, 'Dados')
  backups = join(raiz, 'Backups')
  chave = randomBytes(32)
})
afterEach(() => rmSync(raiz, { recursive: true, force: true }))

const NOVAS = ['cancelamento_solicitado_em', 'cancelamento_pedido_motivo', 'renovacao_retornar_em', 'renovacao_nota']

/** Banco na versão 2 (como a versão anterior do programa deixou), com dados em todas as tabelas. */
function bancoV2(caminho: string, k = chave): Db {
  const db = abrirBanco(caminho, k, { criar: true })
  db.exec(inicial)
  db.exec(saude)
  db.pragma('user_version = 2')
  const cli = (nome: string) =>
    Number(db.prepare(`INSERT INTO clientes (nome, tipo, telefone, criado_em) VALUES (?, 'pessoa', '(11) 3333-4444', '2026-01-10')`).run(nome).lastInsertRowid)
  const a = cli('Ana')
  const b = cli('Bruno')
  const ca = Number(db.prepare(
    `INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, premio, situacao_renovacao, campos_produto, criado_em)
     VALUES (?, 'automovel', 'Porto', '2026-01-10', '2027-01-10', 1200, 'aguardando_cliente', '{"placa":"ABC1D23"}', '2026-01-10')`
  ).run(a).lastInsertRowid)
  const cb = Number(db.prepare(
    `INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, situacao, cancelado_em, motivo_cancelamento, criado_em)
     VALUES (?, 'vida', 'Azul', '', '2027-03-01', 'cancelado', '2026-06-01', 'Caro', '2026-03-01')`
  ).run(b).lastInsertRowid)
  db.prepare(`INSERT INTO beneficiarios (contrato_id, nome, entrada, valor_mensal) VALUES (?, 'Bia', '2026-03-01', 320.5)`).run(cb)
  db.prepare(`INSERT INTO cotacoes (cliente_id, produto, origem, etapa, retornar_em, criado_em) VALUES (?, 'vida', 'whatsapp', 'nova', '2026-12-20', '2026-12-17')`).run(a)
  db.prepare(`INSERT INTO sinistros (contrato_id, data, tipo, situacao, criado_em) VALUES (?, '2026-05-01', 'Colisão', 'em_analise', '2026-05-02')`).run(ca)
  db.prepare(`INSERT INTO documentos (cliente_id, contrato_id, tipo, caminho_relativo, nome_original, data, criado_em)
              VALUES (?, ?, 'apolice', 'Ana/Automóvel/a.pdf', 'a.pdf', '2026-01-10', '2026-01-10')`).run(a, ca)
  db.prepare(`INSERT INTO historico (entidade, entidade_id, evento, em) VALUES ('contrato', ?, 'criado', '2026-01-10')`).run(ca)
  return db
}

const instantaneo = (db: Db) => Object.fromEntries(
  ['clientes', 'beneficiarios', 'cotacoes', 'sinistros', 'documentos', 'historico'].map((t) => [t, db.prepare(`SELECT * FROM ${t} ORDER BY id`).all()])
    .concat([['contratos', db.prepare(`SELECT ${colunasV2.join(', ')} FROM contratos ORDER BY id`).all()]])
)
const colunasV2 = [
  'id', 'cliente_id', 'produto', 'seguradora', 'numero_apolice', 'inicio', 'fim', 'premio', 'forma_pagamento', 'situacao',
  'situacao_renovacao', 'cancelado_em', 'motivo_cancelamento', 'renovado_de', 'campos_produto', 'criado_em'
]
const colunas = (db: Db) => (db.prepare('PRAGMA table_info(contratos)').all() as { name: string }[]).map((c) => c.name)

describe('migração 003 (registro rápido)', () => {
  it('versão 2 com dados → 3: tudo intacto, colunas novas vazias, CHECK de situação igual', () => {
    const db = bancoV2(join(raiz, 'rassan.db'))
    const antes = instantaneo(db)
    const sqlAntes = (db.prepare(`SELECT sql FROM sqlite_master WHERE name = 'contratos'`).get() as { sql: string }).sql
    migrar(db)
    expect(VERSAO_ATUAL).toBe(3)
    expect(db.pragma('user_version', { simple: true })).toBe(3)
    expect(instantaneo(db)).toEqual(antes)
    expect(colunas(db)).toEqual([...colunasV2, ...NOVAS])
    for (const c of NOVAS) expect(db.prepare(`SELECT COUNT(*) n FROM contratos WHERE ${c} IS NOT NULL`).get()).toEqual({ n: 0 })
    // só ADD COLUMN: a definição original (com o CHECK de situacao) continua lá
    const sqlDepois = (db.prepare(`SELECT sql FROM sqlite_master WHERE name = 'contratos'`).get() as { sql: string }).sql
    expect(sqlDepois.startsWith(sqlAntes.slice(0, sqlAntes.lastIndexOf(')')))).toBe(true)
    expect(() => db.prepare(`UPDATE contratos SET situacao = 'pendente' WHERE id = 1`).run()).toThrow(/CHECK/)
    // o programa continua lendo os contratos antigos do mesmo jeito (sem campos novos quando vazios)
    expect(obterContrato(db, 1)).not.toHaveProperty('cancelamentoSolicitadoEm')
    expect(listarRenovaveis(db, '2026-12-21')[0]).not.toHaveProperty('retornarEm')
    db.close()
  })

  it('versão 1 vai direto para a 3', () => {
    const db = abrirBanco(join(raiz, 'v1.db'), chave, { criar: true })
    db.exec(inicial)
    db.pragma('user_version = 1')
    const vistos: [number, number][] = []
    migrar(db, { antes: (de, para) => { vistos.push([de, para]) } })
    expect(vistos).toEqual([[1, 3]])
    expect(colunas(db)).toEqual([...colunasV2, ...NOVAS])
    db.close()
  })

  it('cópia antes falha: nada muda (fica na versão 2, sem colunas novas)', () => {
    const db = bancoV2(join(raiz, 'rassan.db'))
    const antes = instantaneo(db)
    expect(() => migrar(db, { antes: () => { throw new Error('disco cheio') } })).toThrow('disco cheio')
    expect(db.pragma('user_version', { simple: true })).toBe(2)
    expect(colunas(db)).toEqual(colunasV2)
    expect(instantaneo(db)).toEqual(antes)
    db.close()
  })

  it('erro no meio da 003 desfaz tudo (transação)', () => {
    const db = bancoV2(join(raiz, 'rassan.db'))
    db.exec('ALTER TABLE contratos ADD COLUMN renovacao_nota TEXT') // a última instrução da 003 vai falhar
    expect(() => migrar(db)).toThrow()
    expect(db.pragma('user_version', { simple: true })).toBe(2)
    expect(colunas(db)).not.toContain('cancelamento_solicitado_em')
    db.close()
  })
})

describe('entrar com banco da versão 2', () => {
  async function prepararV2() {
    const { chaveMestra, arquivo } = criarChaves('senha-bem-forte')
    mkdirSync(dados, { recursive: true })
    writeFileSync(join(dados, 'chaves.json'), JSON.stringify(arquivo))
    bancoV2(join(dados, 'rassan.db'), chaveMestra).close()
    return chaveMestra
  }

  it('grava a cópia conferida (v2) em antes-da-migracao-v2-para-v3 e depois migra', async () => {
    const k = await prepararV2()
    const acesso = criarServicoAcesso(dados, { pastaBackups: backups, agora: () => '2026-12-21T08:00' })
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
    expect(readdirSync(backups)).toEqual(['antes-da-migracao-v2-para-v3-2026-12-21-0800'])
    const copia = join(backups, 'antes-da-migracao-v2-para-v3-2026-12-21-0800', 'rassan.db')
    expect(verificarCopia(copia, k)).toBe(true)
    const velho = abrirBanco(copia, k)
    expect(velho.pragma('user_version', { simple: true })).toBe(2)
    expect(velho.prepare('SELECT COUNT(*) n FROM contratos').get()).toEqual({ n: 2 })
    velho.close()
    const db = acesso.obterDb()
    expect(db.pragma('user_version', { simple: true })).toBe(3)
    expect(db.prepare('SELECT COUNT(*) n FROM sinistros').get()).toEqual({ n: 1 })
    acesso.fechar()
  })

  it('se a cópia falha: não entra e o banco continua na versão 2 com os dados', async () => {
    const k = await prepararV2()
    writeFileSync(backups, 'não é pasta')
    const acesso = criarServicoAcesso(dados, { pastaBackups: backups, agora: () => '2026-12-21T08:00' })
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'atualizacao_falhou' })
    expect(acesso.aberto()).toBe(false)
    const db = abrirBanco(join(dados, 'rassan.db'), k)
    expect(db.pragma('user_version', { simple: true })).toBe(2)
    expect(colunas(db)).toEqual(colunasV2)
    expect(db.prepare('SELECT COUNT(*) n FROM cotacoes').get()).toEqual({ n: 1 })
    db.close()
  })
})
