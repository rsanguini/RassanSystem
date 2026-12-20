// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import {
  achaDuplicado, atualizarCliente, buscarClientes, criarCliente, obterCliente, ValidacaoCliente
} from '@/main/repos/clientes'
import {
  esvaziarVencidos, listarLixeira, moverParaLixeira, restaurarCliente
} from '@/main/repos/lixeira'
import { hojeISO } from '@/shared/data'

let pasta: string
let db: Db
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-cli-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

function contrato(clienteId: number, fim: string, extra: { situacao?: string; placa?: string } = {}) {
  db.prepare(
    `INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, situacao, campos_produto, criado_em)
     VALUES (?, 'automovel', 'Porto', '2025-01-01', ?, ?, ?, '2025-01-01')`
  ).run(clienteId, fim, extra.situacao ?? 'ativo', JSON.stringify(extra.placa ? { placa: extra.placa } : {}))
}
const novo = (nome: string, extra = {}) => criarCliente(db, { tipo: 'pessoa', nome, telefone: '11 99999-0000', ...extra }, HOJE)

describe('cadastro', () => {
  it('só nome e telefone funciona', () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Maria', telefone: '11 98888-7777' }, HOJE)
    expect(c.id).toBeGreaterThan(0)
    expect(obterCliente(db, c.id)).toMatchObject({ nome: 'Maria', documento: null, email: null, apagadoEm: null })
    expect(db.prepare("SELECT count(*) n FROM historico WHERE entidade='cliente' AND entidade_id=?").get(c.id)).toEqual({ n: 1 })
  })

  it('só nome e e-mail também funciona', () => {
    expect(criarCliente(db, { tipo: 'empresa', nome: 'ACME', email: 'a@acme.com' }, HOJE).nome).toBe('ACME')
  })

  it('sem contato é recusado', () => {
    expect(() => criarCliente(db, { tipo: 'pessoa', nome: 'Sem Contato' }, HOJE)).toThrow(ValidacaoCliente)
    expect(() => criarCliente(db, { tipo: 'pessoa', nome: 'X', telefone: '  ', email: '' }, HOJE)).toThrow(
      'Informe um telefone ou e-mail.'
    )
  })

  it('sem nome é recusado', () => {
    expect(() => criarCliente(db, { tipo: 'pessoa', nome: '  ', telefone: '1' }, HOJE)).toThrow('Informe o nome.')
  })

  it('atualizar valida do mesmo jeito e grava', () => {
    const c = novo('Ana')
    expect(() => atualizarCliente(db, c.id, { tipo: 'pessoa', nome: 'Ana' }, HOJE)).toThrow(ValidacaoCliente)
    const r = atualizarCliente(db, c.id, { tipo: 'empresa', nome: 'Ana ME', email: 'a@a.com', observacao: 'ok' }, HOJE)
    expect(r).toMatchObject({ tipo: 'empresa', nome: 'Ana ME', telefone: null, observacao: 'ok' })
  })
})

describe('duplicados', () => {
  it('CPF repetido, com ou sem pontuação, devolve o cliente existente', () => {
    const a = novo('Carlos', { documento: '123.456.789-09' })
    expect(achaDuplicado(db, '12345678909')?.id).toBe(a.id)
    expect(achaDuplicado(db, '123.456.789-09')?.id).toBe(a.id)
    expect(achaDuplicado(db, '000.000.000-00')).toBeNull()
    expect(achaDuplicado(db, '')).toBeNull()
  })
  it('não é erro cadastrar de novo; ignora a si mesmo e quem está na Lixeira', () => {
    const a = novo('Carlos', { documento: '123.456.789-09' })
    expect(() => novo('Carlos 2', { documento: '12345678909' })).not.toThrow()
    expect(achaDuplicado(db, '12345678909', a.id)?.nome).toBe('Carlos 2')
    moverParaLixeira(db, a.id, HOJE)
    expect(achaDuplicado(db, '12345678909', -1)?.nome).toBe('Carlos 2')
  })
})

describe('busca', () => {
  it('`joao` acha `João`, ignorando acento e caixa', () => {
    novo('João Silva'); novo('Maria')
    expect(buscarClientes(db, { texto: 'joao' }, HOJE).map((c) => c.nome)).toEqual(['João Silva'])
    expect(buscarClientes(db, { texto: 'JOÃO' }, HOJE)).toHaveLength(1)
    expect(buscarClientes(db, { texto: 'silva' }, HOJE)).toHaveLength(1)
  })
  it('acha por documento, com ou sem pontuação', () => {
    novo('Carlos', { documento: '123.456.789-09' }); novo('Outro')
    expect(buscarClientes(db, { texto: '12345678909' }, HOJE)).toHaveLength(1)
    expect(buscarClientes(db, { texto: '123.456' }, HOJE)).toHaveLength(1)
    expect(buscarClientes(db, { texto: '456789' }, HOJE)).toHaveLength(1)
  })
  it('acha por placa (qualquer grafia)', () => {
    const c = novo('Pedro'); novo('Paulo')
    contrato(c.id, '2027-06-01', { placa: 'abc-1d23' })
    for (const q of ['ABC1D23', 'abc-1d23', 'abc 1d23']) {
      expect(buscarClientes(db, { texto: q }, HOJE).map((r) => r.nome)).toEqual(['Pedro'])
    }
  })
  it('filtra por tipo', () => {
    novo('Pessoa A'); criarCliente(db, { tipo: 'empresa', nome: 'Empresa B', email: 'e@e.com' }, HOJE)
    expect(buscarClientes(db, { tipo: 'empresa' }, HOJE).map((c) => c.nome)).toEqual(['Empresa B'])
    expect(buscarClientes(db, { tipo: 'pessoa' }, HOJE).map((c) => c.nome)).toEqual(['Pessoa A'])
  })
  it('ordem alfabética pt-BR (acento não muda a posição)', () => {
    for (const n of ['Ícaro', 'Bruna', 'Álvaro', 'zélia', 'Carla']) novo(n)
    expect(buscarClientes(db, {}, HOJE).map((c) => c.nome)).toEqual(['Álvaro', 'Bruna', 'Carla', 'Ícaro', 'zélia'])
  })
  it('vence30: dia 30 entra, dia 31 sai; hoje entra; cancelado e vencido não contam', () => {
    const d30 = novo('D30'); contrato(d30.id, '2027-01-19')
    const d31 = novo('D31'); contrato(d31.id, '2027-01-20')
    const d0 = novo('D0'); contrato(d0.id, '2026-12-20')
    const canc = novo('Cancelado'); contrato(canc.id, '2027-01-01', { situacao: 'cancelado' })
    const venc = novo('Vencido'); contrato(venc.id, '2026-12-19')
    novo('SemContrato')
    expect(buscarClientes(db, { vence30: true }, HOJE).map((c) => c.nome)).toEqual(['D0', 'D30'])
  })
  it('resumo: próximo vencimento (ativo mais próximo) e faixa', () => {
    const c = novo('Zeca')
    contrato(c.id, '2027-05-01'); contrato(c.id, '2027-01-25'); contrato(c.id, '2026-12-25', { situacao: 'cancelado' })
    novo('Sem')
    const [sem, zeca] = buscarClientes(db, {}, HOJE)
    expect(sem).toMatchObject({ nome: 'Sem', proximoVencimento: null, faixa: null })
    expect(zeca).toMatchObject({ proximoVencimento: '2027-01-25', faixa: 'de31a60', telefone: '11 99999-0000' })
  })
})

describe('Lixeira', () => {
  it('cliente apagado some da busca e volta ao restaurar, com histórico', () => {
    const c = novo('Lia')
    moverParaLixeira(db, c.id, HOJE)
    expect(buscarClientes(db, {}, HOJE)).toHaveLength(0)
    expect(listarLixeira(db, HOJE)).toEqual([
      { id: c.id, nome: 'Lia', tipo: 'pessoa', apagadoEm: HOJE, diasRestantes: 90 }
    ])
    restaurarCliente(db, c.id, HOJE)
    expect(buscarClientes(db, {}, HOJE)).toHaveLength(1)
    expect(listarLixeira(db, HOJE)).toHaveLength(0)
    expect(obterCliente(db, c.id)?.apagadoEm).toBeNull()
    const eventos = db.prepare("SELECT evento FROM historico WHERE entidade='cliente' AND entidade_id=? ORDER BY id").all(c.id)
    expect(eventos.map((e) => (e as { evento: string }).evento)).toEqual(['criado', 'movido_lixeira', 'restaurado'])
  })

  it('dias restantes = 90 menos os dias passados', () => {
    const c = novo('Lia'); moverParaLixeira(db, c.id, '2026-12-10')
    expect(listarLixeira(db, HOJE)[0].diasRestantes).toBe(80)
  })

  it("esvaziarVencidos('2027-03-11') remove apagado em 2026-12-10 e mantém 2026-12-20", () => {
    const velho = novo('Velho'); const novoC = novo('Recente'); const ativo = novo('Ativo')
    contrato(velho.id, '2027-01-01')
    db.prepare("INSERT INTO sinistros (contrato_id, data, criado_em) SELECT id, '2026-01-01', '2026-01-01' FROM contratos WHERE cliente_id=?").run(velho.id)
    db.prepare("INSERT INTO cotacoes (cliente_id, produto, origem, criado_em) VALUES (?, 'vida', 'whatsapp', '2026-01-01')").run(velho.id)
    db.prepare("INSERT INTO documentos (cliente_id, tipo, caminho_relativo, nome_original, criado_em) VALUES (?, 'outro', 'x.pdf', 'x.pdf', '2026-01-01')").run(velho.id)
    moverParaLixeira(db, velho.id, '2026-12-10')
    moverParaLixeira(db, novoC.id, '2026-12-20')
    expect(esvaziarVencidos(db, '2027-03-11')).toBe(1)
    expect(obterCliente(db, velho.id)).toBeNull()
    expect(obterCliente(db, novoC.id)).not.toBeNull()
    expect(obterCliente(db, ativo.id)).not.toBeNull()
    for (const t of ['contratos', 'sinistros', 'cotacoes', 'documentos']) {
      expect(db.prepare(`SELECT count(*) n FROM ${t}`).get()).toEqual({ n: 0 })
    }
  })

  it('limite de 90 dias: no 90º ainda fica, no 91º sai', () => {
    const c = novo('Limite'); moverParaLixeira(db, c.id, '2026-12-10')
    expect(esvaziarVencidos(db, '2027-03-10')).toBe(0)
    expect(listarLixeira(db, '2027-03-10')[0].diasRestantes).toBe(0)
    expect(esvaziarVencidos(db, '2027-03-11')).toBe(1)
  })
})

describe('hojeISO', () => {
  it('usa a data local, não UTC', () => {
    expect(hojeISO(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(hojeISO(new Date(2027, 0, 1, 0, 1))).toBe('2027-01-01')
  })
})
