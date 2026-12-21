// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import {
  adicionarBeneficiario, darSaidaBeneficiario, listarBeneficiarios, vidasAtivas, ValidacaoBeneficiario
} from '@/main/repos/beneficiarios'
import { buscarClientes, criarCliente } from '@/main/repos/clientes'
import {
  cancelarContrato, criarContrato, listarContratos, obterContrato, reativarContrato, ValidacaoContrato
} from '@/main/repos/contratos'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import { PRODUTOS, type NovoContrato } from '@/shared/tipos'

let pasta: string
let db: Db
let clienteId: number
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-ctr-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
  clienteId = criarCliente(db, { tipo: 'pessoa', nome: 'Maria', telefone: '11 98888-7777' }, HOJE).id
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const auto = (extra: Partial<NovoContrato> = {}): NovoContrato => ({
  clienteId, produto: 'automovel', seguradora: 'Porto', fim: '2027-03-01', ...extra
})
const saude = (extra: Partial<NovoContrato> = {}): NovoContrato => ({
  clienteId, produto: 'convenios_saude', seguradora: 'Amil', inicio: '2026-06-01', fim: '2027-06-01',
  camposProduto: { tipo_plano: 'empresarial', aniversario: '2027-06-01' }, ...extra
})
const historico = (id: number) =>
  db.prepare("SELECT evento, detalhe, em FROM historico WHERE entidade='contrato' AND entidade_id=? ORDER BY id").all(id) as
    { evento: string; detalhe: string | null; em: string }[]
const erro = (f: () => unknown) => { try { f() } catch (e) { return e as Error } return undefined }

describe('criarContrato', () => {
  it('automóvel guarda placa (normalizada), modelo, ano e proteção em campos_produto', () => {
    const c = criarContrato(db, auto({
      numeroApolice: '123', inicio: '2026-03-01', premio: 2500.5, formaPagamento: 'Cartão em 10x',
      camposProduto: { placa: 'abc-1d23', modelo: 'Gol', ano: '2020', tipo_protecao: 'Compreensiva' }
    }), HOJE)
    expect(c.camposProduto).toEqual({ placa: 'ABC1D23', modelo: 'Gol', ano: '2020', tipo_protecao: 'Compreensiva' })
    expect(c).toMatchObject({ numeroApolice: '123', inicio: '2026-03-01', premio: 2500.5, situacao: 'ativo' })
    const bruto = db.prepare('SELECT campos_produto FROM contratos WHERE id=?').get(c.id) as { campos_produto: string }
    expect(JSON.parse(bruto.campos_produto).placa).toBe('ABC1D23')
    expect(historico(c.id)).toEqual([{ evento: 'criado', detalhe: null, em: HOJE }])
  })

  it('placa e CNPJ preenchidos têm de ser válidos', () => {
    expect(erro(() => criarContrato(db, auto({ camposProduto: { placa: 'AB-12' } }), HOJE))).toBeInstanceOf(ValidacaoContrato)
    expect(criarContrato(db, auto({ camposProduto: { placa: 'abc1234' } }), HOJE).camposProduto.placa).toBe('ABC1234')
    const emp = (cnpj: string) => () => criarContrato(db, { ...auto(), produto: 'empresarial', camposProduto: { cnpj } }, HOJE)
    expect(emp('11.222')).toThrow('CNPJ incompleto')
    expect(emp('11.222.333/0001-82')).toThrow('CNPJ inválido')
    expect(emp('11222333000181')().camposProduto.cnpj).toBe('11.222.333/0001-81')
  })

  it('a placa gravada é achada na busca de clientes', () => {
    criarContrato(db, auto({ camposProduto: { placa: 'abc 1d23' } }), HOJE)
    expect(buscarClientes(db, { texto: 'ABC-1D23' }, HOJE).map((c) => c.id)).toEqual([clienteId])
  })

  it('só produto, seguradora e fim são obrigatórios; início ausente vira null', () => {
    const c = criarContrato(db, auto(), HOJE)
    expect(c.inicio).toBeNull()
    expect(c.premio).toBeNull()
    expect(c.camposProduto).toEqual({})
  })

  it('aceita os 10 produtos (saúde com aniversário)', () => {
    for (const p of PRODUTOS) {
      const extra = p.id === 'convenios_saude' ? { camposProduto: { aniversario: '2027-01-01' } } : {}
      expect(criarContrato(db, auto({ produto: p.id, ...extra }), HOJE).produto).toBe(p.id)
    }
  })

  it('campos vazios são descartados', () => {
    expect(criarContrato(db, auto({ camposProduto: { placa: '  ', modelo: 'Gol' } }), HOJE).camposProduto).toEqual({ modelo: 'Gol' })
  })

  it.each([
    ['produto fora da lista', { produto: 'barco' as never }],
    ['sem seguradora', { seguradora: '  ' }],
    ['sem fim', { fim: '' }],
    ['data impossível', { fim: '2027-02-30' }],
    ['início impossível', { inicio: '2026-13-01' }],
    ['fim antes do início', { inicio: '2027-03-02' }],
    ['prêmio negativo', { premio: -1 }],
    ['campo desconhecido', { camposProduto: { cor: 'azul' } }],
    ['data inválida em campo de data', { produto: 'viagem' as const, camposProduto: { data_ida: '2027-02-30' } }],
    ['opção inválida', { produto: 'residencial' as const, camposProduto: { tipo_imovel: 'castelo' } }],
    ['cliente inexistente', { clienteId: 999 }]
  ])('recusa: %s', (_nome, extra) => {
    const e = erro(() => criarContrato(db, auto(extra as Partial<NovoContrato>), HOJE))
    expect(e).toBeInstanceOf(ValidacaoContrato)
    expect(db.prepare('SELECT COUNT(*) n FROM contratos').get()).toEqual({ n: 0 })
  })

  it('início igual ao fim é aceito (dia único)', () => {
    expect(criarContrato(db, auto({ inicio: '2027-03-01' }), HOJE).inicio).toBe('2027-03-01')
  })

  it('plano de saúde exige o aniversário do contrato', () => {
    const e = erro(() => criarContrato(db, saude({ camposProduto: { tipo_plano: 'familiar' } }), HOJE))
    expect(e).toBeInstanceOf(ValidacaoContrato)
    expect(e!.message).toMatch(/Aniversário/)
    expect(erro(() => criarContrato(db, saude({ camposProduto: { aniversario: '2027-02-30' } }), HOJE))).toBeInstanceOf(ValidacaoContrato)
  })

  it('CAMPOS_PRODUTO cobre os 10 produtos e só saúde tem campo obrigatório', () => {
    expect(Object.keys(CAMPOS_PRODUTO).sort()).toEqual(PRODUTOS.map((p) => p.id).sort())
    const obrig = Object.entries(CAMPOS_PRODUTO).filter(([, cs]) => cs.some((c) => c.obrigatorio)).map(([p]) => p)
    expect(obrig).toEqual(['convenios_saude'])
  })
})

describe('cancelar e reativar', () => {
  it('cancelar muda a situação, grava data e motivo, registra no histórico e não remove a linha', () => {
    const c = criarContrato(db, auto(), HOJE)
    cancelarContrato(db, c.id, '2026-12-21', ' Vendeu o carro ')
    expect(obterContrato(db, c.id)).toMatchObject({
      situacao: 'cancelado', canceladoEm: '2026-12-21', motivoCancelamento: 'Vendeu o carro'
    })
    expect(db.prepare('SELECT COUNT(*) n FROM contratos').get()).toEqual({ n: 1 })
    expect(historico(c.id).at(-1)).toEqual({ evento: 'cancelado', detalhe: 'Vendeu o carro', em: '2026-12-21' })
  })

  it('exige motivo e data válida', () => {
    const c = criarContrato(db, auto(), HOJE)
    expect(erro(() => cancelarContrato(db, c.id, HOJE, '   '))).toBeInstanceOf(ValidacaoContrato)
    expect(erro(() => cancelarContrato(db, c.id, '2026-02-30', 'x'))).toBeInstanceOf(ValidacaoContrato)
    expect(obterContrato(db, c.id)!.situacao).toBe('ativo')
  })

  it('cancelar duas vezes é recusado e não duplica o histórico', () => {
    const c = criarContrato(db, auto(), HOJE)
    cancelarContrato(db, c.id, HOJE, 'a')
    expect(erro(() => cancelarContrato(db, c.id, HOJE, 'b'))).toBeInstanceOf(ValidacaoContrato)
    expect(historico(c.id).filter((h) => h.evento === 'cancelado')).toHaveLength(1)
  })

  it('contrato inexistente dá erro claro', () => {
    expect(erro(() => cancelarContrato(db, 99, HOJE, 'x'))!.message).toMatch(/não encontrado/)
  })

  it('reativar volta a ativo, limpa data e motivo e registra no histórico', () => {
    const c = criarContrato(db, auto(), HOJE)
    cancelarContrato(db, c.id, HOJE, 'a')
    reativarContrato(db, c.id, '2026-12-22')
    expect(obterContrato(db, c.id)).toMatchObject({ situacao: 'ativo', canceladoEm: null, motivoCancelamento: null })
    expect(historico(c.id).map((h) => h.evento)).toEqual(['criado', 'cancelado', 'reativado'])
    expect(historico(c.id).at(-1)!.em).toBe('2026-12-22')
  })

  it('reativar contrato ativo é recusado', () => {
    const c = criarContrato(db, auto(), HOJE)
    expect(erro(() => reativarContrato(db, c.id, HOJE))).toBeInstanceOf(ValidacaoContrato)
    expect(historico(c.id)).toHaveLength(1)
  })
})

describe('beneficiários', () => {
  it('vidasAtivas não conta quem tem data de saída', () => {
    const c = criarContrato(db, saude(), HOJE)
    adicionarBeneficiario(db, c.id, { nome: 'Ana', parentesco: 'titular' }, HOJE)
    adicionarBeneficiario(db, c.id, { nome: 'Bia', parentesco: 'dependente', nascimento: '2015-05-05' }, HOJE)
    adicionarBeneficiario(db, c.id, { nome: 'Caio', entrada: '2026-09-01' }, HOJE)
    expect(vidasAtivas(db, c.id)).toBe(3)
    const bia = listarBeneficiarios(db, c.id).find((b) => b.nome === 'Bia')!
    darSaidaBeneficiario(db, bia.id, '2026-12-01')
    expect(vidasAtivas(db, c.id)).toBe(2)
    const lista = listarBeneficiarios(db, c.id)
    expect(lista.map((b) => b.nome)).toEqual(['Ana', 'Caio', 'Bia'])
    expect(lista[2].saida).toBe('2026-12-01')
    expect(historico(c.id).map((h) => h.evento)).toContain('beneficiario_saida')
  })

  it('entrada padrão é o início do contrato, ou hoje se não houver', () => {
    const c = criarContrato(db, saude(), HOJE)
    const d = criarContrato(db, saude({ inicio: undefined }), HOJE)
    adicionarBeneficiario(db, c.id, { nome: 'Ana' }, HOJE)
    adicionarBeneficiario(db, d.id, { nome: 'Dora' }, HOJE)
    expect(listarBeneficiarios(db, c.id)[0].entrada).toBe('2026-06-01')
    expect(listarBeneficiarios(db, d.id)[0].entrada).toBe(HOJE)
  })

  it('recusa beneficiário em produto que não é saúde, nome vazio, data ruim e saída repetida', () => {
    const a = criarContrato(db, auto(), HOJE)
    expect(erro(() => adicionarBeneficiario(db, a.id, { nome: 'X' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    const c = criarContrato(db, saude(), HOJE)
    expect(erro(() => adicionarBeneficiario(db, c.id, { nome: ' ' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(erro(() => adicionarBeneficiario(db, c.id, { nome: 'X', nascimento: '2020-02-30' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(erro(() => adicionarBeneficiario(db, 99, { nome: 'X' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    adicionarBeneficiario(db, c.id, { nome: 'Ana' }, HOJE)
    const id = listarBeneficiarios(db, c.id)[0].id
    expect(erro(() => darSaidaBeneficiario(db, id, '2026-13-01'))).toBeInstanceOf(ValidacaoBeneficiario)
    darSaidaBeneficiario(db, id, '2026-12-01')
    expect(erro(() => darSaidaBeneficiario(db, id, '2026-12-02'))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(erro(() => darSaidaBeneficiario(db, 999, '2026-12-02'))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(db.prepare('SELECT COUNT(*) n FROM beneficiarios').get()).toEqual({ n: 1 })
  })

  it('saída antes da entrada é recusada; igual ou depois é aceita', () => {
    const c = criarContrato(db, saude(), HOJE)
    adicionarBeneficiario(db, c.id, { nome: 'Ana', entrada: '2026-09-10' }, HOJE)
    adicionarBeneficiario(db, c.id, { nome: 'Bia', entrada: '2026-09-10' }, HOJE)
    adicionarBeneficiario(db, c.id, { nome: 'Caio', entrada: '2026-09-10' }, HOJE)
    const [ana, bia, caio] = ['Ana', 'Bia', 'Caio'].map((n) => listarBeneficiarios(db, c.id).find((b) => b.nome === n)!)
    const e = erro(() => darSaidaBeneficiario(db, ana.id, '2026-09-09'))
    expect(e).toBeInstanceOf(ValidacaoBeneficiario)
    expect(e!.message).toMatch(/saída/i)
    expect(vidasAtivas(db, c.id)).toBe(3)
    expect(listarBeneficiarios(db, c.id).find((b) => b.id === ana.id)!.saida).toBeNull()
    darSaidaBeneficiario(db, bia.id, '2026-09-10')
    darSaidaBeneficiario(db, caio.id, '2026-12-01')
    expect(vidasAtivas(db, c.id)).toBe(1)
  })

  it('entrada inválida é recusada ao adicionar', () => {
    const c = criarContrato(db, saude(), HOJE)
    expect(erro(() => adicionarBeneficiario(db, c.id, { nome: 'X', entrada: '2026-02-30' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(vidasAtivas(db, c.id)).toBe(0)
  })
})

describe('datas e prêmio no repo', () => {
  it('ano bissexto: 2028-02-29 aceito; 2100-02-29 e 2027-02-29 recusados', () => {
    expect(criarContrato(db, auto({ fim: '2028-02-29' }), HOJE).fim).toBe('2028-02-29')
    for (const fim of ['2100-02-29', '2027-02-29']) {
      expect(erro(() => criarContrato(db, auto({ fim }), HOJE))).toBeInstanceOf(ValidacaoContrato)
    }
  })

  it('prêmio NaN, Infinity e negativo são recusados; zero é aceito', () => {
    for (const premio of [NaN, Infinity, -0.01]) {
      expect(erro(() => criarContrato(db, auto({ premio }), HOJE))).toBeInstanceOf(ValidacaoContrato)
    }
    expect(criarContrato(db, auto({ premio: 0 }), HOJE).premio).toBe(0)
  })
})

describe('listarContratos', () => {
  it('traz dias, faixa e vidas ativas; cancelados por último', () => {
    const a = criarContrato(db, auto({ fim: '2026-12-30' }), HOJE)
    const s = criarContrato(db, saude({ fim: '2027-02-01' }), HOJE)
    const v = criarContrato(db, auto({ fim: '2026-12-01' }), HOJE)
    const x = criarContrato(db, auto({ fim: '2026-12-25' }), HOJE)
    cancelarContrato(db, x.id, HOJE, 'a')
    adicionarBeneficiario(db, s.id, { nome: 'Ana' }, HOJE)
    const l = listarContratos(db, clienteId, HOJE)
    expect(l.map((c) => c.id)).toEqual([v.id, a.id, s.id, x.id])
    expect(l.map((c) => [c.dias, c.faixa])).toEqual([[-19, 'vencido'], [10, 'ate30'], [43, 'de31a60'], [5, 'ate30']])
    expect(l.map((c) => c.vidasAtivas)).toEqual([null, null, 1, null])
  })
})

describe('busca de clientes com campos_produto malformado', () => {
  it('uma linha com JSON inválido não derruba a lista', () => {
    criarContrato(db, auto({ camposProduto: { placa: 'ABC1D23' } }), HOJE)
    db.prepare(
      `INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, campos_produto, criado_em)
       VALUES (?, 'automovel', 'X', '', '2027-01-01', '{quebrado', ?)`
    ).run(clienteId, HOJE)
    expect(() => buscarClientes(db, {}, HOJE)).not.toThrow()
    expect(buscarClientes(db, { texto: 'abc1d23' }, HOJE)).toHaveLength(1)
    expect(listarContratos(db, clienteId, HOJE)).toHaveLength(2)
  })
})
