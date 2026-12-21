import type { Db } from './banco'
import { exibirDocumento, exibirPlaca } from '@/shared/campos'
import { dataBR, dataISOValida } from '@/shared/data'
import { nomeNormalizado } from '@/shared/dominio'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import {
  mesValido, nomeMes, ultimoDiaDoMes, type BlocoRelatorio, type EventoRelatorio, type RelatorioMensal, type TipoEventoRelatorio,
  type TotaisRelatorio
} from '@/shared/relatorio'
import {
  ORIGENS_COTACAO, PRODUTOS, SITUACOES_SINISTRO, type Contrato, type OrigemCotacao, type Produto, type SituacaoSinistro
} from '@/shared/tipos'
import { todosContratos } from './repos/contratos'

/*
 * Relatório mensal: o que foi feito no mês, um bloco por cliente + seguro. Função pura sobre o banco: só lê, `hoje` é parâmetro
 * (mês corrente = do dia 1 até hoje). Cada tipo de evento vem do histórico (datado) e, quando o histórico não tem a data, de campos
 * datados da própria linha. O que é derivado está em docs/uso-rapido.md (seção Relatórios).
 */

export class ValidacaoRelatorio extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoRelatorio'
    Object.setPrototypeOf(this, ValidacaoRelatorio.prototype)
  }
}

/** Ordem dos eventos no mesmo dia: a ordem em que as coisas costumam acontecer. */
const ORDEM: Record<TipoEventoRelatorio, number> = {
  cotacao_criada: 10, cotacao_andamento: 20, cotacao_fechada: 30, cotacao_perdida: 31, contrato_novo: 40,
  renovacao_andamento: 50, nao_renovou: 55, renovacao_concluida: 60,
  cancelamento_solicitado: 70, cancelamento_desistido: 71, cancelamento_confirmado: 80, contrato_reativado: 85,
  sinistro_aberto: 90, sinistro_situacao: 91, sinistro_encerrado: 92, pdf: 100, saude_entrada: 110, saude_saida: 111
}

type ContratoLinha = Contrato & { renovadoDe: number | null }

interface Evento extends EventoRelatorio {
  chave: string
  rank: number
  seq: number
  contratoId?: number
  cotacaoId?: number
}

interface LinhaHistorico { entidade: string; entidade_id: number; evento: string; detalhe: string | null; em: string }
interface LinhaCotacao {
  id: number; cliente_id: number; produto: Produto; origem: OrigemCotacao; etapa: string; retornar_em: string | null
  motivo_perda: string | null; contrato_id: number | null; criado_em: string
}
interface LinhaSinistro { id: number; contrato_id: number; data: string; tipo: string | null; criado_em: string }
interface LinhaDocumento {
  id: number; cliente_id: number; contrato_id: number | null; cotacao_id: number | null; sinistro_id: number | null
  tipo: string; caminho_relativo: string; criado_em: string
}
interface LinhaBeneficiario { nome: string; parentesco: string | null; entrada: string | null; saida: string | null; contrato_id: number }
interface LinhaCliente { id: number; nome: string; documento: string | null; telefone: string | null; email: string | null }

const comparaNome = (a: string, b: string) => nomeNormalizado(a).localeCompare(nomeNormalizado(b), 'pt-BR')
const rotuloProduto = (p: Produto) => PRODUTOS.find((x) => x.id === p)?.rotulo ?? p
const nomeArquivo = (caminho: string) => caminho.slice(caminho.lastIndexOf('/') + 1)
const textoVigencia = (inicio: string | null, fim: string) => (inicio ? `${dataBR(inicio)} a ${dataBR(fim)}` : `até ${dataBR(fim)}`)
const comMotivo = (base: string, motivo: string | null | undefined) => (motivo && motivo.trim() ? `${base}: ${motivo.trim()}` : base)
const rotuloSituacao = (s: string) => SITUACOES_SINISTRO[s as SituacaoSinistro] ?? s

/** "Placa ABC-1D23 · Modelo Onix": só os campos do produto que estão preenchidos. */
export function detalheProduto(produto: Produto, campos: Record<string, string>): string {
  return CAMPOS_PRODUTO[produto]
    .map((c) => {
      const v = String(campos[c.chave] ?? '').trim()
      if (!v) return ''
      if (c.tipo === 'opcoes') return c.opcoes?.find((o) => o.valor === v)?.rotulo ?? v
      const texto = c.chave === 'placa' ? exibirPlaca(v) : c.tipo === 'data' && dataISOValida(v) ? dataBR(v) : v
      return `${c.rotulo} ${texto}`
    })
    .filter(Boolean)
    .join(' · ')
}

export function montarRelatorioMensal(db: Db, mes: string, hoje: string): RelatorioMensal {
  if (!mesValido(mes)) throw new ValidacaoRelatorio('Mês inválido.')
  if (!dataISOValida(hoje)) throw new ValidacaoRelatorio('Data de hoje inválida.')
  const inicio = `${mes}-01`
  const fimMes = ultimoDiaDoMes(mes)
  if (hoje < inicio) throw new ValidacaoRelatorio('Este mês ainda não começou.')
  const parcial = hoje < fimMes
  const fim = parcial ? hoje : fimMes

  // ---- dados (só de clientes fora da Lixeira) ----
  const clientes = new Map(
    (db.prepare('SELECT id, nome, documento, telefone, email FROM clientes WHERE apagado_em IS NULL').all() as LinhaCliente[]).map((c) => [c.id, c])
  )
  const contratos = new Map<number, ContratoLinha>(todosContratos(db).filter((c) => clientes.has(c.clienteId)).map((c) => [c.id, c]))
  const cotacoes = (db.prepare('SELECT * FROM cotacoes ORDER BY id').all() as LinhaCotacao[]).filter((q) => clientes.has(q.cliente_id))
  const historico = db.prepare(`SELECT entidade, entidade_id, evento, detalhe, em FROM historico WHERE entidade IN ('cotacao','contrato','sinistro') ORDER BY id`).all() as LinhaHistorico[]
  const histDe = (entidade: string, id: number) => historico.filter((h) => h.entidade === entidade && h.entidade_id === id)

  // linha do seguro = contrato mais as renovações dele (renovado_de); a chave é o contrato original
  const raiz = (id: number): number => {
    const visto = new Set<number>()
    let atual = contratos.get(id)
    while (atual?.renovadoDe && contratos.has(atual.renovadoDe) && !visto.has(atual.id)) {
      visto.add(atual.id)
      atual = contratos.get(atual.renovadoDe)
    }
    return atual?.id ?? id
  }
  const cadeia = new Map<number, ContratoLinha[]>()
  for (const c of contratos.values()) {
    const r = raiz(c.id)
    cadeia.set(r, [...(cadeia.get(r) ?? []), c])
  }
  const chaveSeguro = (contratoId: number) => `seguro:${raiz(contratoId)}`
  const chaveCotacao = (q: LinhaCotacao) => (q.contrato_id && contratos.has(q.contrato_id) ? chaveSeguro(q.contrato_id) : `cotacao:${q.cliente_id}:${q.produto}`)

  // ---- eventos (todos até o fim do período; só os do período aparecem, os anteriores dão a situação) ----
  const todos: Evento[] = []
  let seq = 0
  const add = (chave: string, data: string, tipo: TipoEventoRelatorio, texto: string, extra: { contratoId?: number; cotacaoId?: number } = {}) => {
    if (data <= fim) todos.push({ chave, data, tipo, texto, rank: ORDEM[tipo], seq: seq++, ...extra })
  }

  // cotações
  for (const q of cotacoes) {
    const chave = chaveCotacao(q)
    const h = histDe('cotacao', q.id)
    const base = { cotacaoId: q.id }
    add(chave, q.criado_em, 'cotacao_criada',
      `Cotação criada${q.etapa === 'nova' ? '' : ' e enviada ao cliente'} (${ORIGENS_COTACAO[q.origem] ?? q.origem})`, base)
    for (const e of h.filter((x) => x.evento === 'etapa')) {
      const d = e.detalhe ?? ''
      if (d === 'aguardando') add(chave, e.em, 'cotacao_andamento', 'Cotação: aguardando resposta do cliente', base)
      else if (d === 'enviada') add(chave, e.em, 'cotacao_andamento', 'Cotação reenviada ao cliente', base)
    }
    if (q.etapa === 'perdida') {
      const perda = h.filter((x) => x.evento === 'etapa' && (x.detalhe ?? '').startsWith('perdida')).at(-1)
      // sem registro da data (dados anteriores ao relatório): vale a data em que a cotação foi criada
      add(chave, perda?.em ?? q.criado_em, 'cotacao_perdida', comMotivo('Cotação perdida', q.motivo_perda), base)
    }
    if (q.etapa === 'fechada') {
      const c = q.contrato_id ? contratos.get(q.contrato_id) : undefined
      const data = h.filter((x) => x.evento === 'fechada').at(-1)?.em ?? c?.criadoEm ?? q.criado_em
      add(chave, data, 'cotacao_fechada',
        c ? `Cotação fechada — contrato emitido (${c.seguradora}, vigência ${textoVigencia(c.inicio, c.fim)})` : 'Cotação fechada', base)
    }
  }
  const comCotacao = new Set(cotacoes.map((q) => q.contrato_id).filter((x): x is number => x !== null))

  // contratos
  for (const c of contratos.values()) {
    const chave = chaveSeguro(c.id)
    const base = { contratoId: c.id }
    if (c.renovadoDe) {
      add(chave, c.criadoEm, 'renovacao_concluida', `Renovação concluída — nova vigência de ${textoVigencia(c.inicio, c.fim)}`, base)
    } else if (!comCotacao.has(c.id)) {
      add(chave, c.criadoEm, 'contrato_novo', `Contrato cadastrado (${c.seguradora}, vigência ${textoVigencia(c.inicio, c.fim)})`, base)
    }
    const h = histDe('contrato', c.id)
    for (const e of h) {
      if (e.evento === 'renovacao_andamento') add(chave, e.em, 'renovacao_andamento', comMotivo('Renovação em andamento', e.detalhe), base)
      else if (e.evento === 'nao_renovou') add(chave, e.em, 'nao_renovou', 'Não renovou — seguro seguiu sem renovação', base)
      else if (e.evento === 'cancelamento_solicitado') add(chave, e.em, 'cancelamento_solicitado', comMotivo('Pedido de cancelamento feito à seguradora', e.detalhe), base)
      else if (e.evento === 'cancelamento_desistido') add(chave, e.em, 'cancelamento_desistido', 'Pedido de cancelamento desistido (o seguro continua ativo)', base)
      else if (e.evento === 'reativado') add(chave, e.em, 'contrato_reativado', 'Seguro reativado', base)
      else if (e.evento === 'cancelado') add(chave, e.em, 'cancelamento_confirmado', comMotivo('Cancelamento confirmado', e.detalhe), base)
    }
    // cancelado sem registro no histórico (dado antigo): vale a data do próprio contrato
    if (c.situacao === 'cancelado' && c.canceladoEm && !h.some((e) => e.evento === 'cancelado' && e.em === c.canceladoEm)) {
      add(chave, c.canceladoEm, 'cancelamento_confirmado', comMotivo('Cancelamento confirmado', c.motivoCancelamento), base)
    }
  }

  // sinistros
  const sinistros = (db.prepare('SELECT id, contrato_id, data, tipo, criado_em FROM sinistros ORDER BY id').all() as LinhaSinistro[])
    .filter((s) => contratos.has(s.contrato_id))
  const sinistroPorId = new Map(sinistros.map((s) => [s.id, s]))
  for (const s of sinistros) {
    const chave = chaveSeguro(s.contrato_id)
    const tipo = s.tipo?.trim() || 'sem tipo'
    const h = histDe('sinistro', s.id)
    add(chave, h.find((e) => e.evento === 'aberto')?.em ?? s.criado_em, 'sinistro_aberto', `Sinistro aberto: ${tipo} (ocorrido em ${dataBR(s.data)})`)
    for (const e of h.filter((x) => x.evento === 'situacao')) {
      const [de, para] = (e.detalhe ?? '').split(' → ')
      if (para && ['pago', 'negado', 'encerrado'].includes(para)) {
        add(chave, e.em, 'sinistro_encerrado', `Sinistro (${tipo}) encerrado: ${rotuloSituacao(para)}`)
      } else {
        add(chave, e.em, 'sinistro_situacao', para ? `Sinistro (${tipo}) mudou de situação: ${rotuloSituacao(de)} → ${rotuloSituacao(para)}` : `Sinistro (${tipo}) mudou de situação`)
      }
    }
  }

  // PDFs: do contrato; senão do sinistro; senão da cotação; senão só do cliente
  const documentos = (db.prepare('SELECT id, cliente_id, contrato_id, cotacao_id, sinistro_id, tipo, caminho_relativo, criado_em FROM documentos ORDER BY id').all() as LinhaDocumento[])
    .filter((d) => clientes.has(d.cliente_id))
  const cotacaoPorId = new Map(cotacoes.map((q) => [q.id, q]))
  for (const d of documentos) {
    let chave = `cliente:${d.cliente_id}`
    let cotacaoId: number | undefined
    const sin = d.sinistro_id ? sinistroPorId.get(d.sinistro_id) : undefined
    const cot = d.cotacao_id ? cotacaoPorId.get(d.cotacao_id) : undefined
    if (d.contrato_id && contratos.has(d.contrato_id)) chave = chaveSeguro(d.contrato_id)
    else if (sin) chave = chaveSeguro(sin.contrato_id)
    else if (cot) { chave = chaveCotacao(cot); cotacaoId = cot.id }
    add(chave, d.criado_em, 'pdf', `PDF anexado: ${nomeArquivo(d.caminho_relativo)}`, cotacaoId ? { cotacaoId } : {})
  }

  // planos de saúde: entradas e saídas de vidas (datas das próprias vidas)
  const vidas = db.prepare('SELECT nome, parentesco, entrada, saida, contrato_id FROM beneficiarios ORDER BY id').all() as LinhaBeneficiario[]
  for (const b of vidas) {
    const c = contratos.get(b.contrato_id)
    if (!c || c.produto !== 'convenios_saude') continue
    const quem = `${b.nome}${b.parentesco ? ` (${b.parentesco})` : ''}`
    if (b.entrada) add(chaveSeguro(c.id), b.entrada, 'saude_entrada', `Entrada de ${quem}`)
    if (b.saida) add(chaveSeguro(c.id), b.saida, 'saude_saida', `Saída de ${quem}`)
  }

  // ---- período e totais ----
  const ordenar = (a: Evento, b: Evento) => a.data.localeCompare(b.data) || a.rank - b.rank || a.seq - b.seq
  todos.sort(ordenar)
  const doPeriodo = todos.filter((e) => e.data >= inicio)
  const conta = (tipo: TipoEventoRelatorio) => doPeriodo.filter((e) => e.tipo === tipo).length
  const contratosDistintos = (tipo: TipoEventoRelatorio) => new Set(doPeriodo.filter((e) => e.tipo === tipo).map((e) => e.contratoId)).size
  const vidasAtivas = (db.prepare(
    `SELECT COUNT(*) AS n FROM beneficiarios b JOIN contratos c ON c.id = b.contrato_id JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL AND c.produto = 'convenios_saude' AND (c.situacao = 'ativo' OR c.cancelado_em > @fim)
        AND (b.entrada IS NULL OR b.entrada <= @fim) AND (b.saida IS NULL OR b.saida > @fim)`
  ).get({ fim }) as { n: number }).n
  const totais: TotaisRelatorio = {
    cotacoesAbertas: conta('cotacao_criada'),
    cotacoesFechadas: conta('cotacao_fechada'),
    cotacoesPerdidas: conta('cotacao_perdida'),
    contratosNovos: [...contratos.values()].filter((c) => !c.renovadoDe && c.criadoEm >= inicio && c.criadoEm <= fim).length,
    renovacoes: conta('renovacao_concluida'),
    renovacoesEmAndamento: contratosDistintos('renovacao_andamento'),
    naoRenovou: contratosDistintos('nao_renovou'),
    cancelamentos: conta('cancelamento_confirmado'),
    pedidosCancelamento: conta('cancelamento_solicitado'),
    sinistrosAbertos: conta('sinistro_aberto'),
    sinistrosEncerrados: conta('sinistro_encerrado'),
    pdfsAnexados: conta('pdf'),
    saude: { entradas: conta('saude_entrada'), saidas: conta('saude_saida'), vidasAtivas: vidas ? vidasAtivas : 0 }
  }

  // ---- blocos ----
  const porChave = new Map<string, Evento[]>()
  for (const e of doPeriodo) porChave.set(e.chave, [...(porChave.get(e.chave) ?? []), e])
  const situacaoSeguro = (v: ContratoLinha): string => {
    let estado = 'Ativo'
    for (const e of todos.filter((x) => x.contratoId === v.id)) {
      if (e.tipo === 'cancelamento_solicitado') estado = `Cancelamento solicitado em ${dataBR(e.data)}`
      else if (e.tipo === 'cancelamento_desistido' || e.tipo === 'contrato_reativado') estado = 'Ativo'
      else if (e.tipo === 'cancelamento_confirmado') estado = `Cancelado em ${dataBR(e.data)}${v.motivoCancelamento && v.canceladoEm === e.data ? ` — ${v.motivoCancelamento}` : ''}`
    }
    return estado
  }
  const situacaoCotacoes = (ids: number[]): string => ids
    .map((id) => {
      const q = cotacaoPorId.get(id)!
      const perdida = todos.some((e) => e.cotacaoId === id && e.tipo === 'cotacao_perdida')
      return perdida ? comMotivo('Cotação perdida', q.motivo_perda) : `Cotação em aberto${q.retornar_em ? ` — retornar ao cliente em ${dataBR(q.retornar_em)}` : ''}`
    })
    .join('; ')

  const lista: { bloco: BlocoRelatorio; ordem: number }[] = []
  for (const [chave, eventos] of porChave) {
    const eventosBloco: EventoRelatorio[] = eventos.map(({ data, tipo, texto }) => ({ data, tipo, texto }))
    const [tipoChave, a, b] = chave.split(':')
    if (tipoChave === 'seguro') {
      const membros = cadeia.get(Number(a)) ?? []
      const v = [...membros].reverse().find((c) => c.criadoEm <= fim) ?? membros[0]
      const cli = clientes.get(v.clienteId)!
      lista.push({
        ordem: Number(a),
        bloco: {
          chave, tipo: 'seguro', clienteId: cli.id, clienteNome: cli.nome, documento: exibirDocumento(cli.documento), contato: contato(cli),
          produto: v.produto, produtoRotulo: rotuloProduto(v.produto), detalhe: detalheProduto(v.produto, v.camposProduto),
          seguradora: v.seguradora, vigencia: { inicio: v.inicio, fim: v.fim }, premio: v.premio, numeroApolice: v.numeroApolice ?? '',
          situacao: situacaoSeguro(v), eventos: eventosBloco
        }
      })
    } else if (tipoChave === 'cotacao') {
      const cli = clientes.get(Number(a))!
      const produto = b as Produto
      const ids = [...new Set(eventos.map((e) => e.cotacaoId).filter((x): x is number => x !== undefined))]
      lista.push({
        ordem: 0,
        bloco: {
          chave, tipo: 'cotacao', clienteId: cli.id, clienteNome: cli.nome, documento: exibirDocumento(cli.documento), contato: contato(cli),
          produto, produtoRotulo: rotuloProduto(produto), detalhe: '', seguradora: '', vigencia: null, premio: null, numeroApolice: '',
          situacao: situacaoCotacoes(ids), eventos: eventosBloco
        }
      })
    } else {
      const cli = clientes.get(Number(a))!
      lista.push({
        ordem: 0,
        bloco: {
          chave, tipo: 'cliente', clienteId: cli.id, clienteNome: cli.nome, documento: exibirDocumento(cli.documento), contato: contato(cli),
          produto: null, produtoRotulo: 'Sem seguro específico', detalhe: '', seguradora: '', vigencia: null, premio: null, numeroApolice: '',
          situacao: '', eventos: eventosBloco
        }
      })
    }
  }
  const tipoOrdem = { seguro: 0, cotacao: 1, cliente: 2 }
  lista.sort((x, y) =>
    comparaNome(x.bloco.clienteNome, y.bloco.clienteNome) || x.bloco.clienteId - y.bloco.clienteId ||
    Number(x.bloco.produto === null) - Number(y.bloco.produto === null) ||
    comparaNome(x.bloco.produtoRotulo, y.bloco.produtoRotulo) ||
    tipoOrdem[x.bloco.tipo] - tipoOrdem[y.bloco.tipo] || x.ordem - y.ordem)
  const blocos = lista.map((l) => l.bloco)

  return { mes, nomeMes: nomeMes(mes), periodo: { inicio, fim, parcial }, totais, blocos, vazio: blocos.length === 0 }
}

const contato = (c: LinhaCliente) => [c.telefone, c.email].filter((x) => x && x.trim()).join(' · ')
