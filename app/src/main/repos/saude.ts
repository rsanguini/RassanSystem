import type { Db } from '../banco'
import { dataISOValida } from '@/shared/data'
import { contemTexto, diasParaVencer, faixaVencimento, nomeNormalizado, proximoAniversario, somarDias } from '@/shared/dominio'
import type {
  FaixaAniversario, FiltroPlanosSaude, ItemMovimentoSaude, ItemPlanoSaude, MovimentoSaude, ResumoPlanosSaude, SituacaoContrato,
  TipoCliente, TipoPlanoSaude, TotaisSaude
} from '@/shared/tipos'
import { SQL_VIDA_ATIVA } from './beneficiarios'

/*
 * Planos de saúde (convênios médicos): uma linha por contrato, com vidas, valores, aniversário (reajuste) e o
 * movimento de entradas e saídas. Tudo calculado aqui no main; `hoje` é sempre parâmetro.
 * Ficam de fora: clientes na Lixeira, contratos cancelados (salvo pedido) e o contrato antigo que já foi renovado
 * (a nova vigência aparece no lugar dele, com as mesmas vidas).
 */

export class ValidacaoSaude extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoSaude'
    Object.setPrototypeOf(this, ValidacaoSaude.prototype)
  }
}

/** Janela dos avisos de aniversário: até 30 dias destaque; de 31 a 60, aviso. */
export const DIAS_AVISO_ANIVERSARIO = 60

const TIPOS: TipoPlanoSaude[] = ['individual', 'familiar', 'empresarial']

interface LinhaPlano {
  id: number
  cliente_id: number
  nome: string
  tipo_cliente: TipoCliente
  seguradora: string
  numero_apolice: string | null
  fim: string
  premio: number | null
  situacao: SituacaoContrato
  operadora: unknown
  tipo_plano: unknown
  aniversario: unknown
  vidas: number
  titulares: number
  dependentes: number
  soma: number | null
  sem_valor: number
}

const comparaNome = (a: string, b: string) => nomeNormalizado(a).localeCompare(nomeNormalizado(b), 'pt-BR')
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
/** soma de reais sem sobra de ponto flutuante (centavos) */
const reais = (v: number) => Math.round(v * 100) / 100

/** Agregados das vidas ativas (LEFT JOIN beneficiarios b ... AND SQL_VIDA_ATIVA, GROUP BY c.id). */
const SQL_TOTAIS = `COUNT(b.id) AS vidas,
            COALESCE(SUM(CASE WHEN lower(trim(b.parentesco)) = 'titular' THEN 1 ELSE 0 END), 0) AS titulares,
            COALESCE(SUM(CASE WHEN lower(trim(b.parentesco)) = 'dependente' THEN 1 ELSE 0 END), 0) AS dependentes,
            SUM(b.valor_mensal) AS soma,
            COALESCE(SUM(CASE WHEN b.id IS NOT NULL AND b.valor_mensal IS NULL THEN 1 ELSE 0 END), 0) AS sem_valor`

type LinhaTotais = Pick<LinhaPlano, 'vidas' | 'titulares' | 'dependentes' | 'soma' | 'sem_valor' | 'premio'>

function paraTotais(l: LinhaTotais): TotaisSaude {
  const porVidas = l.soma !== null
  return {
    vidasAtivas: l.vidas, titulares: l.titulares, dependentes: l.dependentes,
    mensalidade: porVidas ? reais(l.soma!) : l.premio, origemMensalidade: porVidas ? 'vidas' : l.premio !== null ? 'premio' : null,
    vidasSemValor: l.sem_valor
  }
}

/** Totais de um contrato de plano de saúde em `hoje` (para a ficha). null se o contrato não existe ou não é saúde. */
export function totaisSaude(db: Db, contratoId: number, hoje: string): TotaisSaude | null {
  const l = db.prepare(
    `SELECT c.premio, ${SQL_TOTAIS}
       FROM contratos c LEFT JOIN beneficiarios b ON b.contrato_id = c.id AND ${SQL_VIDA_ATIVA}
      WHERE c.id = @id AND c.produto = 'convenios_saude' GROUP BY c.id`
  ).get({ id: contratoId, hoje }) as LinhaTotais | undefined
  return l ? paraTotais(l) : null
}

function linhas(db: Db, hoje: string, incluirCancelados: boolean): LinhaPlano[] {
  const json = (chave: string) => `CASE WHEN json_valid(c.campos_produto) THEN json_extract(c.campos_produto, '$.${chave}') END`
  return db.prepare(
    `SELECT c.id, c.cliente_id, cl.nome, cl.tipo AS tipo_cliente, c.seguradora, c.numero_apolice, c.fim, c.premio, c.situacao,
            ${json('operadora')} AS operadora, ${json('tipo_plano')} AS tipo_plano, ${json('aniversario')} AS aniversario,
            ${SQL_TOTAIS}
       FROM contratos c
       JOIN clientes cl ON cl.id = c.cliente_id
       LEFT JOIN beneficiarios b ON b.contrato_id = c.id AND ${SQL_VIDA_ATIVA}
      WHERE cl.apagado_em IS NULL AND c.produto = 'convenios_saude'
        AND (@cancelados = 1 OR c.situacao = 'ativo')
        AND NOT EXISTS (SELECT 1 FROM contratos s WHERE s.renovado_de = c.id)
      GROUP BY c.id`
  ).all({ hoje, cancelados: incluirCancelados ? 1 : 0 }) as LinhaPlano[]
}

function paraItem(l: LinhaPlano, hoje: string): ItemPlanoSaude {
  const aniversario = dataISOValida(l.aniversario) ? l.aniversario : null
  const proximo = aniversario ? proximoAniversario(aniversario, hoje) : null
  const dias = proximo ? diasParaVencer(proximo, hoje) : null
  const f = dias === null ? null : faixaVencimento(dias)
  const faixa: FaixaAniversario | null = f === 'ate30' || f === 'de31a60' ? f : null
  const tipo = TIPOS.find((t) => t === l.tipo_plano) ?? null
  return {
    contratoId: l.id, clienteId: l.cliente_id, clienteNome: l.nome, clienteTipo: l.tipo_cliente,
    operadora: texto(l.operadora) || l.seguradora, tipoPlano: tipo, situacao: l.situacao, numeroApolice: l.numero_apolice,
    ...paraTotais(l),
    aniversario, proximoAniversario: proximo, diasAniversario: dias, faixaAniversario: faixa, fimVigencia: l.fim
  }
}

function todos(db: Db, hoje: string, incluirCancelados = false): ItemPlanoSaude[] {
  return linhas(db, hoje, incluirCancelados).map((l) => paraItem(l, hoje))
}

/** Planos de saúde com filtros (campos vazios não filtram) e ordem (padrão: aniversário mais próximo; sem data por último). */
export function listarPlanosSaude(db: Db, filtro: FiltroPlanosSaude = {}, hoje: string): ItemPlanoSaude[] {
  const f = filtro ?? {}
  const operadora = f.operadora ? nomeNormalizado(f.operadora) : ''
  const itens = todos(db, hoje, f.incluirCancelados === true).filter((i) =>
    (!f.texto || contemTexto(i.clienteNome, f.texto) || contemTexto(i.operadora, f.texto)) &&
    (!operadora || nomeNormalizado(i.operadora) === operadora) &&
    (!f.tipo || i.tipoPlano === f.tipo) &&
    (!f.empresariais || i.tipoPlano === 'empresarial') &&
    (!f.comVidas || i.vidasAtivas > 0) &&
    (!f.faixa || (f.faixa === 'ate60' ? i.faixaAniversario !== null : i.faixaAniversario === f.faixa)))
  const porNome = (a: ItemPlanoSaude, b: ItemPlanoSaude) => comparaNome(a.clienteNome, b.clienteNome) || a.contratoId - b.contratoId
  const porAniversario = (a: ItemPlanoSaude, b: ItemPlanoSaude) =>
    (a.diasAniversario ?? Infinity) - (b.diasAniversario ?? Infinity) || porNome(a, b)
  const ordem = f.ordem === 'vidas'
    ? (a: ItemPlanoSaude, b: ItemPlanoSaude) => b.vidasAtivas - a.vidasAtivas || porAniversario(a, b)
    : f.ordem === 'nome' ? porNome : porAniversario
  return itens.sort((a, b) => {
    const r = ordem(a, b)
    return Number.isNaN(r) ? porNome(a, b) : r
  })
}

/** Números dos cartões do topo (lista padrão, sem filtros) e o movimento do mês de `hoje`. */
export function resumoSaude(db: Db, hoje: string): ResumoPlanosSaude {
  const itens = todos(db, hoje)
  const mes = hoje.slice(0, 7)
  const m = movimentoSaude(db, mes, hoje)
  const operadoras = new Map<string, string>()
  for (const i of itens) if (!operadoras.has(nomeNormalizado(i.operadora))) operadoras.set(nomeNormalizado(i.operadora), i.operadora)
  return {
    contratos: itens.length,
    vidasAtivas: itens.reduce((s, i) => s + i.vidasAtivas, 0),
    mensalidadeTotal: reais(itens.reduce((s, i) => s + (i.mensalidade ?? 0), 0)),
    aniversarios60: itens.filter((i) => i.faixaAniversario !== null).length,
    mes, entradasMes: m.entradas.length, saidasMes: m.saidas.length,
    operadoras: [...operadoras.values()].sort(comparaNome)
  }
}

/**
 * Entradas e saídas de beneficiários em `mes` (AAAA-MM), por data e nome. Conta contratos ativos e cancelados (o
 * movimento aconteceu), só de clientes fora da Lixeira. `hoje` só valida (datas futuras do mês também aparecem).
 */
export function movimentoSaude(db: Db, mes: string, hoje: string): MovimentoSaude {
  if (typeof mes !== 'string' || !/^\d{4}-\d{2}$/.test(mes) || !dataISOValida(`${mes}-01`)) {
    throw new ValidacaoSaude('Mês inválido.')
  }
  if (!dataISOValida(hoje)) throw new ValidacaoSaude('Data de hoje inválida.')
  const inicio = `${mes}-01`
  const proximo = somarDias(`${mes}-28`, 4).slice(0, 7) + '-01' // primeiro dia do mês seguinte
  const json = `CASE WHEN json_valid(c.campos_produto) THEN json_extract(c.campos_produto, '$.operadora') END`
  const consulta = (coluna: 'entrada' | 'saida') => (db.prepare(
    `SELECT b.id, b.nome, b.contrato_id, c.cliente_id, cl.nome AS cliente, c.seguradora, ${json} AS operadora, b.parentesco, b.${coluna} AS data
       FROM beneficiarios b
       JOIN contratos c ON c.id = b.contrato_id
       JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL AND c.produto = 'convenios_saude' AND b.${coluna} >= ? AND b.${coluna} < ?`
  ).all(inicio, proximo) as {
    id: number; nome: string; contrato_id: number; cliente_id: number; cliente: string; seguradora: string
    operadora: unknown; parentesco: string | null; data: string
  }[])
    .map((r): ItemMovimentoSaude => ({
      beneficiarioId: r.id, nome: r.nome, contratoId: r.contrato_id, clienteId: r.cliente_id, clienteNome: r.cliente,
      operadora: texto(r.operadora) || r.seguradora, parentesco: r.parentesco, data: r.data, tipo: coluna
    }))
    .sort((a, b) => a.data.localeCompare(b.data) || comparaNome(a.nome, b.nome) || a.beneficiarioId - b.beneficiarioId)
  const entradas = consulta('entrada')
  const saidas = consulta('saida')
  return { mes, entradas, saidas, variacao: entradas.length - saidas.length }
}
