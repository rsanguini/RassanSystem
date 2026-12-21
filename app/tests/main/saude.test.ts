// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import {
  adicionarBeneficiario, atualizarBeneficiario, darSaidaBeneficiario, listarBeneficiarios, vidasAtivas, ValidacaoBeneficiario
} from '@/main/repos/beneficiarios'
import { criarCliente } from '@/main/repos/clientes'
import { cancelarContrato, criarContrato, listarContratos } from '@/main/repos/contratos'
import { moverParaLixeira } from '@/main/repos/lixeira'
import { renovar } from '@/main/repos/renovacoes'
import { listarPlanosSaude, movimentoSaude, resumoSaude, ValidacaoSaude } from '@/main/repos/saude'
import type { NovoContrato, TipoPlanoSaude } from '@/shared/tipos'

let pasta: string
let db: Db
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-saude-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const cliente = (nome: string, tipo: 'pessoa' | 'empresa' = 'empresa') =>
  criarCliente(db, { tipo, nome, telefone: '11 98888-7777' }, '2026-01-01').id

function plano(clienteId: number, o: { operadora?: string; tipo?: TipoPlanoSaude; aniversario?: string; premio?: number; seguradora?: string; fim?: string } = {}) {
  const d: NovoContrato = {
    clienteId, produto: 'convenios_saude', seguradora: o.seguradora ?? 'Amil', inicio: '2026-01-01', fim: o.fim ?? '2027-01-01',
    premio: o.premio,
    camposProduto: {
      ...(o.operadora !== undefined ? { operadora: o.operadora } : { operadora: 'Amil' }),
      tipo_plano: o.tipo ?? 'empresarial', aniversario: o.aniversario ?? '2026-03-15'
    }
  }
  return criarContrato(db, d, '2026-01-01').id
}
const vida = (contratoId: number, nome: string, extra: Record<string, unknown> = {}) => {
  adicionarBeneficiario(db, contratoId, { nome, parentesco: 'titular', entrada: '2026-01-01', ...extra }, '2026-01-01')
  return listarBeneficiarios(db, contratoId).find((b) => b.nome === nome)!
}
const erro = (f: () => unknown) => { try { f() } catch (e) { return e as Error } return undefined }

describe('beneficiário: mensalidade e edição', () => {
  it('guarda valor_mensal em reais (número ou texto brasileiro) e devolve em listarBeneficiarios', () => {
    const c = plano(cliente('Padaria'))
    vida(c, 'Ana', { valorMensal: 450.5 })
    vida(c, 'Bia', { valorMensal: '1.234,56' })
    vida(c, 'Caio')
    const l = listarBeneficiarios(db, c)
    expect(l.map((b) => [b.nome, b.valorMensal])).toEqual([['Ana', 450.5], ['Bia', 1234.56], ['Caio', null]])
  })

  it('recusa mensalidade zero, negativa, com 3 casas ou texto inválido', () => {
    const c = plano(cliente('Padaria'))
    for (const v of [0, -10, 10.123, '1e3', 'abc', Number.NaN, Infinity, '12,345']) {
      expect(erro(() => vida(c, 'X', { valorMensal: v }))).toBeInstanceOf(ValidacaoBeneficiario)
    }
    expect(listarBeneficiarios(db, c)).toEqual([])
  })

  it('atualizarBeneficiario muda nome, vínculo, datas e mensalidade, com histórico', () => {
    const c = plano(cliente('Padaria'))
    const ana = vida(c, 'Ana', { valorMensal: 100 })
    atualizarBeneficiario(db, ana.id, { nome: ' Ana Paula ', parentesco: 'dependente', nascimento: '1990-02-28', entrada: '2026-02-01', valorMensal: '250,00' }, HOJE)
    const b = listarBeneficiarios(db, c)[0]
    expect(b).toMatchObject({ nome: 'Ana Paula', parentesco: 'dependente', nascimento: '1990-02-28', entrada: '2026-02-01', valorMensal: 250, saida: null })
    atualizarBeneficiario(db, ana.id, { valorMensal: null }, HOJE)
    expect(listarBeneficiarios(db, c)[0].valorMensal).toBeNull()
    const h = db.prepare("SELECT evento, detalhe, em FROM historico WHERE entidade='contrato' AND entidade_id=? AND evento='beneficiario_alterado'").all(c)
    expect(h).toEqual([
      { evento: 'beneficiario_alterado', detalhe: 'Ana Paula', em: HOJE },
      { evento: 'beneficiario_alterado', detalhe: 'Ana Paula', em: HOJE }
    ])
  })

  it('atualizarBeneficiario valida: nome vazio, datas, saída antes da entrada, inexistente', () => {
    const c = plano(cliente('Padaria'))
    const ana = vida(c, 'Ana')
    darSaidaBeneficiario(db, ana.id, '2026-06-01')
    expect(erro(() => atualizarBeneficiario(db, ana.id, { nome: '  ' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(erro(() => atualizarBeneficiario(db, ana.id, { nascimento: '2026-02-30' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(erro(() => atualizarBeneficiario(db, ana.id, { entrada: '2026-07-01' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(erro(() => atualizarBeneficiario(db, ana.id, { saida: '2025-12-31' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    expect(erro(() => atualizarBeneficiario(db, 999, { nome: 'X' }, HOJE))).toBeInstanceOf(ValidacaoBeneficiario)
    atualizarBeneficiario(db, ana.id, { saida: '2026-06-30' }, HOJE)
    expect(listarBeneficiarios(db, c)[0].saida).toBe('2026-06-30')
  })

  it('vidas ativas com hoje: entrada = hoje conta; saída = hoje não conta; entrada futura não conta', () => {
    const c = plano(cliente('Padaria'))
    vida(c, 'Entra hoje', { entrada: HOJE })
    vida(c, 'Entra amanhã', { entrada: '2026-12-21' })
    const sai = vida(c, 'Sai hoje')
    darSaidaBeneficiario(db, sai.id, HOJE)
    const sai2 = vida(c, 'Sai amanhã')
    darSaidaBeneficiario(db, sai2.id, '2026-12-21')
    expect(vidasAtivas(db, c, HOJE)).toBe(2) // entra hoje + sai amanhã
    const [l] = listarContratos(db, db.prepare('SELECT cliente_id FROM contratos WHERE id=?').pluck().get(c) as number, HOJE)
    expect(l.vidasAtivas).toBe(2)
  })
})

describe('listarPlanosSaude', () => {
  it('uma linha por contrato com vidas, titulares/dependentes, mensalidade e aniversário', () => {
    const a = cliente('Padaria Pão Quente')
    const c = plano(a, { operadora: 'Bradesco Saúde', aniversario: '2025-01-10' })
    vida(c, 'Ana', { valorMensal: 500 })
    vida(c, 'Bia', { parentesco: 'dependente', valorMensal: 300.25 })
    const caio = vida(c, 'Caio', { parentesco: 'Dependente', valorMensal: 1000 })
    darSaidaBeneficiario(db, caio.id, '2026-11-30')
    const [it] = listarPlanosSaude(db, {}, HOJE)
    expect(it).toMatchObject({
      contratoId: c, clienteId: a, clienteNome: 'Padaria Pão Quente', clienteTipo: 'empresa', operadora: 'Bradesco Saúde',
      tipoPlano: 'empresarial', situacao: 'ativo', vidasAtivas: 2, titulares: 1, dependentes: 1,
      mensalidade: 800.25, origemMensalidade: 'vidas', vidasSemValor: 0,
      aniversario: '2025-01-10', proximoAniversario: '2027-01-10', diasAniversario: 21, faixaAniversario: 'ate30', fimVigencia: '2027-01-01'
    })
  })

  it('sem valor por vida mostra o prêmio do contrato; vidas sem valor são contadas', () => {
    const c1 = plano(cliente('A'), { premio: 1890.5 })
    vida(c1, 'Ana')
    const c2 = plano(cliente('B'), { premio: 999 })
    vida(c2, 'Bia', { valorMensal: 200 })
    vida(c2, 'Beto')
    const c3 = plano(cliente('C'))
    const l = listarPlanosSaude(db, { ordem: 'nome' }, HOJE)
    expect(l.map((i) => [i.contratoId, i.mensalidade, i.origemMensalidade, i.vidasSemValor])).toEqual([
      [c1, 1890.5, 'premio', 1], [c2, 200, 'vidas', 1], [c3, null, null, 0]
    ])
  })

  it('operadora vazia usa a seguradora do contrato', () => {
    plano(cliente('A'), { operadora: '', seguradora: 'SulAmérica' })
    expect(listarPlanosSaude(db, {}, HOJE)[0].operadora).toBe('SulAmérica')
  })

  it('aniversário: virada de ano, hoje conta, e 29/02 vira 28/02 em ano não bissexto', () => {
    const ids = {
      hoje: plano(cliente('Hoje'), { aniversario: '2020-12-20' }),
      ontem: plano(cliente('Ontem'), { aniversario: '2020-12-19' }),
      bissexto: plano(cliente('Bissexto'), { aniversario: '2024-02-29' }),
      jan: plano(cliente('Janeiro'), { aniversario: '2024-01-05' })
    }
    const por = Object.fromEntries(listarPlanosSaude(db, {}, HOJE).map((i) => [i.contratoId, i]))
    expect(por[ids.hoje]).toMatchObject({ proximoAniversario: '2026-12-20', diasAniversario: 0, faixaAniversario: 'ate30' })
    expect(por[ids.ontem]).toMatchObject({ proximoAniversario: '2027-12-19', diasAniversario: 364, faixaAniversario: null })
    expect(por[ids.bissexto]).toMatchObject({ proximoAniversario: '2027-02-28', diasAniversario: 70, faixaAniversario: null })
    expect(por[ids.jan]).toMatchObject({ proximoAniversario: '2027-01-05', diasAniversario: 16 })
    // em ano bissexto o 29/02 se mantém
    const l = listarPlanosSaude(db, {}, '2028-01-01')
    expect(l.find((i) => i.contratoId === ids.bissexto)!.proximoAniversario).toBe('2028-02-29')
  })

  it('faixas: 30 dias = destaque, 31 e 60 = aviso, 61 = nenhuma', () => {
    const d30 = plano(cliente('D30'), { aniversario: '2020-01-19' })
    const d31 = plano(cliente('D31'), { aniversario: '2020-01-20' })
    const d60 = plano(cliente('D60'), { aniversario: '2020-02-18' })
    const d61 = plano(cliente('D61'), { aniversario: '2020-02-19' })
    const f = Object.fromEntries(listarPlanosSaude(db, {}, HOJE).map((i) => [i.contratoId, [i.diasAniversario, i.faixaAniversario]]))
    expect(f[d30]).toEqual([30, 'ate30'])
    expect(f[d31]).toEqual([31, 'de31a60'])
    expect(f[d60]).toEqual([60, 'de31a60'])
    expect(f[d61]).toEqual([61, null])
    expect(listarPlanosSaude(db, { faixa: 'ate30' }, HOJE).map((i) => i.contratoId)).toEqual([d30])
    expect(listarPlanosSaude(db, { faixa: 'de31a60' }, HOJE).map((i) => i.contratoId)).toEqual([d31, d60])
    expect(listarPlanosSaude(db, { faixa: 'ate60' }, HOJE).map((i) => i.contratoId)).toEqual([d30, d31, d60])
  })

  it('aniversário ausente ou inválido no JSON não quebra a lista', () => {
    const c = plano(cliente('A'))
    db.prepare('UPDATE contratos SET campos_produto = ? WHERE id = ?').run('{quebrado', c)
    const [i] = listarPlanosSaude(db, {}, HOJE)
    expect(i).toMatchObject({ aniversario: null, proximoAniversario: null, diasAniversario: null, faixaAniversario: null, tipoPlano: null, operadora: 'Amil' })
  })

  it('exclui Lixeira, cancelados (a não ser pedido), outros produtos e o contrato antigo já renovado', () => {
    const vivo = plano(cliente('Vivo'))
    const lixo = cliente('Lixo')
    plano(lixo)
    moverParaLixeira(db, lixo, HOJE)
    const canc = plano(cliente('Cancelado'))
    cancelarContrato(db, canc, '2026-10-01', 'pediu')
    criarContrato(db, { clienteId: cliente('Carro'), produto: 'automovel', seguradora: 'Porto', fim: '2027-01-01' }, HOJE)
    const velho = plano(cliente('Renovado'))
    const novo = renovar(db, velho, { inicio: '2027-01-01', fim: '2028-01-01' }, HOJE).id
    expect(listarPlanosSaude(db, {}, HOJE).map((i) => i.contratoId).sort()).toEqual([vivo, novo].sort())
    expect(listarPlanosSaude(db, { incluirCancelados: true }, HOJE).map((i) => i.contratoId).sort()).toEqual([vivo, canc, novo].sort())
  })

  it('renovar plano de saúde leva os beneficiários (com mensalidade) para a nova vigência', () => {
    const velho = plano(cliente('Empresa'))
    vida(velho, 'Ana', { valorMensal: 300 })
    const bia = vida(velho, 'Bia')
    darSaidaBeneficiario(db, bia.id, '2026-05-01')
    const novo = renovar(db, velho, { inicio: '2027-01-01', fim: '2028-01-01' }, HOJE).id
    expect(listarBeneficiarios(db, velho)).toEqual([])
    expect(listarBeneficiarios(db, novo).map((b) => [b.nome, b.valorMensal, b.saida])).toEqual([['Ana', 300, null], ['Bia', null, '2026-05-01']])
    const [i] = listarPlanosSaude(db, {}, HOJE)
    expect(i).toMatchObject({ contratoId: novo, vidasAtivas: 1, mensalidade: 300 })
  })

  it('filtros: texto sem acento/caixa (cliente ou operadora), operadora, tipo, empresariais, com vidas', () => {
    const a = plano(cliente('Padaria São João'), { operadora: 'Unimed', tipo: 'empresarial' })
    vida(a, 'Ana')
    const b = plano(cliente('José Silva', 'pessoa'), { operadora: 'Amil', tipo: 'individual' })
    const c = plano(cliente('Família Souza', 'pessoa'), { operadora: 'unimed ', tipo: 'familiar' })
    vida(c, 'Zeca')
    const ids = (f: object) => listarPlanosSaude(db, f, HOJE).map((i) => i.contratoId).sort()
    expect(ids({ texto: 'sao joao' })).toEqual([a])
    expect(ids({ texto: 'UNIMED' })).toEqual([a, c].sort())
    expect(ids({ operadora: 'Unimed' })).toEqual([a, c].sort())
    expect(ids({ tipo: 'individual' })).toEqual([b])
    expect(ids({ empresariais: true })).toEqual([a])
    expect(ids({ comVidas: true })).toEqual([a, c].sort())
    expect(ids({ texto: 'jose', comVidas: true })).toEqual([])
  })

  it('ordem: aniversário mais próximo (padrão), vidas (mais primeiro) e nome', () => {
    const a = plano(cliente('Beta'), { aniversario: '2020-03-01' })
    const b = plano(cliente('alfa'), { aniversario: '2020-01-01' })
    const c = plano(cliente('Ângelo'), { aniversario: '2020-02-01' })
    vida(c, 'X'); vida(c, 'Y'); vida(a, 'Z')
    const d = plano(cliente('Sem data'))
    db.prepare('UPDATE contratos SET campos_produto = ? WHERE id = ?').run('{}', d)
    expect(listarPlanosSaude(db, {}, HOJE).map((i) => i.contratoId)).toEqual([b, c, a, d])
    expect(listarPlanosSaude(db, { ordem: 'vidas' }, HOJE).map((i) => i.contratoId)).toEqual([c, a, b, d])
    expect(listarPlanosSaude(db, { ordem: 'nome' }, HOJE).map((i) => i.contratoId)).toEqual([b, c, a, d])
  })
})

describe('resumoSaude', () => {
  it('totais do que está na lista padrão e movimento do mês de hoje', () => {
    const a = plano(cliente('A'), { operadora: 'Amil', aniversario: '2020-01-10' })
    vida(a, 'Ana', { valorMensal: 100 })
    vida(a, 'Nova', { entrada: '2026-12-05', valorMensal: 50 })
    const sai = vida(a, 'Sai')
    darSaidaBeneficiario(db, sai.id, '2026-12-10')
    const b = plano(cliente('B'), { operadora: 'Unimed', premio: 900, aniversario: '2020-06-01' })
    vida(b, 'Bia')
    const lixo = cliente('Lixo')
    const l = plano(lixo, { operadora: 'Zeta' })
    vida(l, 'Lu', { entrada: '2026-12-01', valorMensal: 5000 })
    moverParaLixeira(db, lixo, HOJE)
    expect(resumoSaude(db, HOJE)).toEqual({
      contratos: 2, vidasAtivas: 3, mensalidadeTotal: 1050, aniversarios60: 1, mes: '2026-12', entradasMes: 1, saidasMes: 1,
      operadoras: ['Amil', 'Unimed']
    })
  })
})

describe('movimentoSaude', () => {
  it('entradas e saídas do mês, com totais e variação; Lixeira fora; virada de ano', () => {
    const a = plano(cliente('Padaria'), { operadora: 'Amil' })
    vida(a, 'Ana', { entrada: '2026-12-01' })
    vida(a, 'Bia', { entrada: '2026-12-31', parentesco: 'dependente' })
    vida(a, 'Velho', { entrada: '2026-11-30' })
    const caio = vida(a, 'Caio', { entrada: '2026-01-01' })
    darSaidaBeneficiario(db, caio.id, '2026-12-15')
    const jan = vida(a, 'Jan', { entrada: '2026-12-20' })
    darSaidaBeneficiario(db, jan.id, '2027-01-01')
    const lixo = cliente('Lixo')
    vida(plano(lixo), 'Lu', { entrada: '2026-12-02' })
    moverParaLixeira(db, lixo, HOJE)
    const m = movimentoSaude(db, '2026-12', HOJE)
    expect(m.mes).toBe('2026-12')
    expect(m.entradas.map((e) => [e.nome, e.data, e.clienteNome, e.operadora, e.parentesco])).toEqual([
      ['Ana', '2026-12-01', 'Padaria', 'Amil', 'titular'], ['Jan', '2026-12-20', 'Padaria', 'Amil', 'titular'],
      ['Bia', '2026-12-31', 'Padaria', 'Amil', 'dependente']
    ])
    expect(m.saidas.map((e) => [e.nome, e.data, e.tipo])).toEqual([['Caio', '2026-12-15', 'saida']])
    expect(m.variacao).toBe(2)
    const j = movimentoSaude(db, '2027-01', HOJE)
    expect(j.entradas).toEqual([])
    expect(j.saidas.map((e) => e.nome)).toEqual(['Jan'])
    expect(j.variacao).toBe(-1)
  })

  it('mês inválido é recusado', () => {
    for (const mes of ['2026-13', '2026-1', '26-12', '', '2026-12-01']) {
      expect(erro(() => movimentoSaude(db, mes, HOJE))).toBeInstanceOf(ValidacaoSaude)
    }
  })
})

describe('totais do plano na ficha (listarContratos)', () => {
  it('traz vidas ativas, titulares/dependentes e mensalidade do contrato de saúde; outros produtos null', () => {
    const cli = cliente('Empresa')
    const c = plano(cli, { premio: 700 })
    vida(c, 'Ana', { valorMensal: 120.1 })
    vida(c, 'Bia', { parentesco: 'dependente', valorMensal: 80.2 })
    vida(c, 'Caio', { parentesco: 'dependente' })
    criarContrato(db, { clienteId: cli, produto: 'automovel', seguradora: 'Porto', fim: '2027-02-01' }, HOJE)
    const l = listarContratos(db, cli, HOJE)
    expect(l.find((x) => x.id === c)!.totaisSaude).toEqual({
      vidasAtivas: 3, titulares: 1, dependentes: 2, mensalidade: 200.3, origemMensalidade: 'vidas', vidasSemValor: 1
    })
    expect(l.find((x) => x.produto === 'automovel')!.totaisSaude).toBeNull()
  })
})
