import { basename } from 'node:path'
import { anexarPdf } from './arquivos'
import type { Db } from './banco'
import { criarCliente, obterCliente } from './repos/clientes'
import { historicoContrato, cancelarContrato, obterContrato } from './repos/contratos'
import { criarCotacao, fecharCotacao, mudarEtapa } from './repos/cotacoes'
import { listarDocumentosCotacao } from './repos/documentos'
import { marcarRenovacao, renovar } from './repos/renovacoes'
import { abrirSinistro, mudarSituacaoSinistro } from './repos/sinistros'
import { dataISOValida } from '@/shared/data'
import { contemTexto, nomeNormalizado } from '@/shared/dominio'
import {
  COMO_COTACAO, ORIGENS_COTACAO, PRODUTOS, SITUACOES_RENOVACAO, SITUACOES_SINISTRO, type ConclusaoRenovacao, type Contrato,
  type DadosContratoFechado, type Documento, type FiltroCancelados, type ItemPedidoCancelamento, type NovoDocumento,
  type OrigemCotacao, type Produto, type RegistroCancelamento, type RegistroCotacao, type RegistroRenovacao, type RegistroSinistro,
  type ResultadoRegistro, type SituacaoRenovacaoAndamento
} from '@/shared/tipos'

/** Erro de validação do registro rápido (mensagem em pt-BR para a tela). */
export class ValidacaoRegistro extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoRegistro'
    Object.setPrototypeOf(this, ValidacaoRegistro.prototype)
  }
}

const ORIGEM_PADRAO: OrigemCotacao = 'whatsapp'
const ANDAMENTO_RENOVACAO: SituacaoRenovacaoAndamento[] = ['aguardando_cliente', 'em_negociacao']
const TEXTO_MAXIMO = 500
const nomeLimpo = (n: string) => n.trim().replace(/\s+/g, ' ')
const texto = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, TEXTO_MAXIMO) : '')

function exigirDia(hoje: string): void {
  if (!dataISOValida(hoje)) throw new ValidacaoRegistro('Data de hoje inválida.')
}

function exigirObjeto(d: unknown): void {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new ValidacaoRegistro('Pedido inválido.')
}

/** Lista de PDFs (caminhos no main-puro) sem repetidos nem vazios. */
const listaPdfs = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((p): p is string => typeof p === 'string' && p !== ''))] : []

function historico(db: Db, entidade: string, id: number, evento: string, em: string, detalhe: string | null = null) {
  db.prepare('INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES (?, ?, ?, ?, ?)').run(entidade, id, evento, detalhe, em)
}

/** Contrato de um cliente fora da Lixeira (o registro rápido nunca mexe em quem está na Lixeira). */
function contratoDeClienteAtivo(db: Db, contratoId: unknown): { contrato: Contrato; clienteNome: string } {
  if (!Number.isInteger(contratoId)) throw new ValidacaoRegistro('Escolha o seguro do cliente.')
  const c = obterContrato(db, contratoId as number)
  if (!c) throw new ValidacaoRegistro('Contrato não encontrado.')
  const cli = db.prepare('SELECT nome, apagado_em FROM clientes WHERE id = ?').get(c.clienteId) as { nome: string; apagado_em: string | null } | undefined
  if (!cli) throw new ValidacaoRegistro('Cliente não encontrado.')
  if (cli.apagado_em) throw new ValidacaoRegistro('Este cliente está na Lixeira. Restaure-o antes de continuar.')
  return { contrato: c, clienteNome: cli.nome }
}

/**
 * Copia cada PDF (nunca move) e registra. Falha num PDF não desfaz o registro: vai para `falhas`.
 * `depois` liga o documento recém-gravado ao que foi registrado (ex.: cotação fechada e o contrato dela).
 */
async function anexarVarios(
  db: Db, raiz: string, pdfs: string[], base: Omit<NovoDocumento, 'origem'>, depois?: (doc: Documento) => void
): Promise<Pick<ResultadoRegistro, 'anexados' | 'falhas'>> {
  let anexados = 0
  const falhas: ResultadoRegistro['falhas'] = []
  for (const origem of pdfs) {
    try {
      const doc = await anexarPdf(db, raiz, { ...base, origem })
      depois?.(doc)
      anexados++
    } catch (e) {
      falhas.push({ nome: basename(origem), motivo: e instanceof Error && e.message ? e.message : 'Não foi possível copiar o arquivo.' })
    }
  }
  return { anexados, falhas }
}

/** Liga um PDF à cotação (e ao contrato, se fechou) sem mexer no arquivo, como `fecharCotacao` faz com os PDFs da cotação. */
const ligarACotacao = (db: Db, cotacaoId: number, contratoId: number | null) => (doc: Documento) => {
  db.prepare('UPDATE documentos SET cotacao_id = ?, contrato_id = ? WHERE id = ?').run(cotacaoId, contratoId, doc.id)
}

function validarContratoFechado(c: unknown): DadosContratoFechado {
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new ValidacaoRegistro('Informe os dados do contrato fechado.')
  return c as DadosContratoFechado
}

// ---------------------------------------------------------------------------------------------
// Cotação

/**
 * Registra uma cotação já enviada ao cliente, numa ação só:
 * - cliente já cadastrado (`clienteId`) ou novo (`nome` + contato opcional). Nome igual ao de um cliente fora da Lixeira só cria
 *   outro com `criarOutro`; cliente da Lixeira nunca é reutilizado nem aceito.
 * - 'aberta': fica "enviada", com retorno (padrão hoje + 3 dias); PDFs opcionais, na pasta "Cotações".
 * - 'fechada': exige PDF e os dados do contrato; cria o contrato (mesmas regras de `criarContrato`) e liga cotação e PDFs a ele.
 * - 'perdida': exige o motivo; PDFs opcionais.
 * Cliente, cotação e contrato numa transação (ou fica tudo ou nada). Depois os PDFs: falha num deles não desfaz o registro.
 */
export async function registrarCotacao(db: Db, raiz: string, d: RegistroCotacao, hoje: string): Promise<ResultadoRegistro> {
  exigirDia(hoje)
  exigirObjeto(d)
  if (!Object.hasOwn(COMO_COTACAO, d.como)) throw new ValidacaoRegistro('Diga como está a cotação: em aberto, fechada ou perdida.')
  const temId = d.clienteId !== undefined && d.clienteId !== null
  const nome = typeof d.nome === 'string' ? nomeLimpo(d.nome) : ''
  if (temId && !Number.isInteger(d.clienteId)) throw new ValidacaoRegistro('Cliente não encontrado.')
  if (!temId && !nome) throw new ValidacaoRegistro('Informe o nome do cliente.')
  if (!PRODUTOS.some((p) => p.id === d.produto)) throw new ValidacaoRegistro('Escolha o produto.')
  const origem = d.origem ?? ORIGEM_PADRAO
  if (!Object.hasOwn(ORIGENS_COTACAO, origem)) throw new ValidacaoRegistro('Escolha a origem da cotação.')
  const seguradora = texto(d.seguradora)
  const pdfs = listaPdfs(d.pdfs)
  const motivo = texto(d.motivo)
  const contato = texto(d.contato)
  let contrato: DadosContratoFechado | null = null
  if (d.como === 'fechada') {
    contrato = validarContratoFechado(d.contrato)
    if (pdfs.length === 0) throw new ValidacaoRegistro('Cotação fechada: anexe o PDF.')
  }
  if (d.como === 'perdida' && !motivo) throw new ValidacaoRegistro('Informe o motivo da perda.')
  if (d.como === 'aberta' && d.retornarEm && !dataISOValida(d.retornarEm)) throw new ValidacaoRegistro('Retornar em: data inválida.')

  if (!temId && d.criarOutro !== true) {
    const q = nomeNormalizado(nome)
    const iguais = (db.prepare('SELECT nome FROM clientes WHERE apagado_em IS NULL').all() as { nome: string }[])
      .some((c) => nomeNormalizado(c.nome) === q)
    if (iguais) throw new ValidacaoRegistro('Já existe cliente com este nome. Use o existente ou escolha criar outro com o mesmo nome.')
  }

  const r = db.transaction(() => {
    let clienteId: number
    if (temId) {
      clienteId = d.clienteId as number
      if (!obterCliente(db, clienteId)) throw new ValidacaoRegistro('Cliente não encontrado.')
    } else {
      const email = contato.includes('@') ? contato : undefined
      clienteId = criarCliente(db, { tipo: 'pessoa', nome, ...(email ? { email } : contato ? { telefone: contato } : {}) }, hoje).id
    }
    // recusa cliente na Lixeira; cria já como "enviada"
    const cot = criarCotacao(db, {
      clienteId, produto: d.produto as Produto, origem, ...(d.como === 'aberta' && d.retornarEm ? { retornarEm: d.retornarEm } : {})
    }, hoje)
    let contratoId: number | null = null
    if (d.como === 'fechada' && contrato) {
      contratoId = fecharCotacao(db, cot.id, { ...contrato, clienteId, produto: d.produto as Produto }, hoje).id
    } else if (d.como === 'perdida') {
      mudarEtapa(db, cot.id, 'perdida', motivo, hoje)
    }
    historico(db, 'cotacao', cot.id, 'registrada', hoje, COMO_COTACAO[d.como])
    return { clienteId, cotacaoId: cot.id, contratoId }
  })()

  // fechada e perdida já não aceitam PDF "da cotação aberta": o PDF vai para "Cotações" e é ligado depois
  const anexo = d.como === 'aberta'
    ? await anexarVarios(db, raiz, pdfs, { clienteId: r.clienteId, cotacaoId: r.cotacaoId, tipo: 'cotacao', data: hoje, seguradora })
    : await anexarVarios(db, raiz, pdfs, { clienteId: r.clienteId, tipo: 'cotacao', data: hoje, seguradora: contrato?.seguradora?.trim() || seguradora },
      ligarACotacao(db, r.cotacaoId, r.contratoId))
  return {
    clienteId: r.clienteId, clienteNome: obterCliente(db, r.clienteId)!.nome, clienteCriado: !temId, cotacaoId: r.cotacaoId,
    ...(r.contratoId !== null ? { contratoId: r.contratoId } : {}), ...anexo
  }
}

/**
 * "Fechou": fecha uma cotação em aberto criando o contrato (transação de `fecharCotacao`) e anexa os PDFs, ligados à cotação e ao
 * contrato. Exige PDF se a cotação ainda não tem nenhum.
 */
export async function concluirCotacao(
  db: Db, raiz: string, cotacaoId: number, d: { contrato: DadosContratoFechado; pdfs?: string[] }, hoje: string
): Promise<ResultadoRegistro> {
  exigirDia(hoje)
  exigirObjeto(d)
  if (!Number.isInteger(cotacaoId)) throw new ValidacaoRegistro('Cotação não encontrada.')
  const contrato = validarContratoFechado(d.contrato)
  const pdfs = listaPdfs(d.pdfs)
  const q = db.prepare('SELECT cliente_id, produto FROM cotacoes WHERE id = ?').get(cotacaoId) as { cliente_id: number; produto: Produto } | undefined
  if (!q) throw new ValidacaoRegistro('Cotação não encontrada.')
  if (pdfs.length === 0 && listarDocumentosCotacao(db, cotacaoId).length === 0) throw new ValidacaoRegistro('Cotação fechada: anexe o PDF.')
  // fecharCotacao: recusa cotação encerrada e cliente na Lixeira; tudo numa transação
  const novo = db.transaction(() => {
    const c = fecharCotacao(db, cotacaoId, { ...contrato, clienteId: q.cliente_id, produto: q.produto }, hoje)
    historico(db, 'cotacao', cotacaoId, 'fechada', hoje, `contrato ${c.id}`)
    return c
  })()
  const anexo = await anexarVarios(db, raiz, pdfs, { clienteId: q.cliente_id, tipo: 'cotacao', data: hoje, seguradora: novo.seguradora },
    ligarACotacao(db, cotacaoId, novo.id))
  return { clienteId: q.cliente_id, clienteNome: obterCliente(db, q.cliente_id)!.nome, clienteCriado: false, cotacaoId, contratoId: novo.id, ...anexo }
}

// ---------------------------------------------------------------------------------------------
// Renovação

/**
 * Conclui a renovação de um contrato ativo: 'renovada' cria a nova vigência por `renovar` (só ela marca "renovado") e anexa os PDFs
 * opcionais ao contrato novo; 'nao_renovou' só marca (não cancela). Cliente na Lixeira é recusado.
 */
export async function concluirRenovacao(
  db: Db, raiz: string, contratoId: number, d: ConclusaoRenovacao, hoje: string
): Promise<ResultadoRegistro> {
  exigirDia(hoje)
  exigirObjeto(d)
  const { contrato, clienteNome } = contratoDeClienteAtivo(db, contratoId)
  const base = { clienteId: contrato.clienteId, clienteNome, clienteCriado: false }
  if (d.como === 'nao_renovou') {
    db.transaction(() => {
      if (db.prepare('SELECT 1 FROM contratos WHERE renovado_de = ?').get(contrato.id)) throw new ValidacaoRegistro('Este contrato já foi renovado.')
      marcarRenovacao(db, contrato.id, 'nao_renovou')
      historicoContrato(db, contrato.id, 'nao_renovou', hoje)
    })()
    return { ...base, contratoId: contrato.id, anexados: 0, falhas: [] }
  }
  if (d.como !== 'renovada') throw new ValidacaoRegistro('Diga como está a renovação.')
  if (!d.nova || typeof d.nova !== 'object') throw new ValidacaoRegistro('Informe a nova vigência.')
  const pdfs = listaPdfs(d.pdfs)
  const novo = renovar(db, contrato.id, d.nova, hoje) // transação; marca a anterior como renovada
  const anexo = await anexarVarios(db, raiz, pdfs, { clienteId: contrato.clienteId, contratoId: novo.id, tipo: 'apolice', data: hoje, seguradora: novo.seguradora })
  return { ...base, contratoId: novo.id, ...anexo }
}

/**
 * Registrar renovação: 'renovada' (já feita: nova vigência, PDFs opcionais) ou 'andamento' (aguardando cliente ou em negociação, com
 * anotação e data de retorno opcionais, que aparecem na tela Renovações até concluir).
 */
export async function registrarRenovacao(db: Db, raiz: string, d: RegistroRenovacao, hoje: string): Promise<ResultadoRegistro> {
  exigirDia(hoje)
  exigirObjeto(d)
  if (d.como === 'renovada') return concluirRenovacao(db, raiz, d.contratoId, { como: 'renovada', nova: d.nova, pdfs: d.pdfs }, hoje)
  if (d.como !== 'andamento') throw new ValidacaoRegistro('Diga como está a renovação: já renovada ou em andamento.')
  if (!ANDAMENTO_RENOVACAO.includes(d.situacao)) throw new ValidacaoRegistro('Escolha: aguardando cliente ou em negociação.')
  if (d.retornarEm && !dataISOValida(d.retornarEm)) throw new ValidacaoRegistro('Retornar em: data inválida.')
  const nota = texto(d.nota)
  const { contrato, clienteNome } = contratoDeClienteAtivo(db, d.contratoId)
  db.transaction(() => {
    if (contrato.situacao !== 'ativo') throw new ValidacaoRegistro('Só é possível renovar um contrato ativo.')
    if (db.prepare('SELECT 1 FROM contratos WHERE renovado_de = ?').get(contrato.id)) throw new ValidacaoRegistro('Este contrato já foi renovado.')
    db.prepare('UPDATE contratos SET situacao_renovacao = ?, renovacao_retornar_em = ?, renovacao_nota = ? WHERE id = ?')
      .run(d.situacao, d.retornarEm || null, nota || null, contrato.id)
    historicoContrato(db, contrato.id, 'renovacao_andamento', hoje, [SITUACOES_RENOVACAO[d.situacao], nota].filter(Boolean).join(' — '))
  })()
  return { clienteId: contrato.clienteId, clienteNome, clienteCriado: false, contratoId: contrato.id, anexados: 0, falhas: [] }
}

// ---------------------------------------------------------------------------------------------
// Sinistro

/**
 * Registrar sinistro já com a situação em que está (aberto, em análise ou já encerrado como pago, negado ou encerrado), numa transação
 * (abertura + troca de situação no histórico). PDFs opcionais na pasta "Sinistros".
 */
export async function registrarSinistro(db: Db, raiz: string, d: RegistroSinistro, hoje: string): Promise<ResultadoRegistro> {
  exigirDia(hoje)
  exigirObjeto(d)
  if (typeof d.situacao !== 'string' || !Object.hasOwn(SITUACOES_SINISTRO, d.situacao)) throw new ValidacaoRegistro('Diga como está o sinistro.')
  const pdfs = listaPdfs(d.pdfs)
  const { contrato, clienteNome } = contratoDeClienteAtivo(db, d.contratoId)
  const s = db.transaction(() => {
    const novo = abrirSinistro(db, { contratoId: contrato.id, data: d.data, tipo: d.tipo, descricao: d.descricao }, hoje)
    if (d.situacao !== 'aberto') mudarSituacaoSinistro(db, novo.id, d.situacao, hoje)
    return novo
  })()
  const anexo = await anexarVarios(db, raiz, pdfs, { clienteId: contrato.clienteId, sinistroId: s.id, tipo: 'outro', data: hoje, seguradora: contrato.seguradora })
  return { clienteId: contrato.clienteId, clienteNome, clienteCriado: false, contratoId: contrato.id, sinistroId: s.id, ...anexo }
}

// ---------------------------------------------------------------------------------------------
// Cancelamento

/**
 * Registrar cancelamento de um contrato ativo: 'cancelado' (já cancelado: `cancelarContrato`) ou 'pedido' (pedido feito à seguradora,
 * esperando confirmação: o contrato continua ativo, com a data e o motivo do pedido guardados). Motivo obrigatório.
 */
export function registrarCancelamento(db: Db, d: RegistroCancelamento, hoje: string): ResultadoRegistro {
  exigirDia(hoje)
  exigirObjeto(d)
  if (d.como !== 'cancelado' && d.como !== 'pedido') throw new ValidacaoRegistro('Diga como está o cancelamento: já cancelado ou pedido em andamento.')
  const motivo = texto(d.motivo)
  if (!motivo) throw new ValidacaoRegistro('Informe o motivo do cancelamento.')
  if (!dataISOValida(d.data)) throw new ValidacaoRegistro('Data do cancelamento inválida.')
  if (d.como === 'pedido' && d.data > hoje) throw new ValidacaoRegistro('A data do pedido não pode ser depois de hoje.')
  const { contrato, clienteNome } = contratoDeClienteAtivo(db, d.contratoId)
  db.transaction(() => {
    const atual = obterContrato(db, contrato.id)!
    if (atual.situacao !== 'ativo') throw new ValidacaoRegistro('Este contrato já está cancelado.')
    if (d.como === 'cancelado') {
      cancelarContrato(db, contrato.id, d.data, motivo) // limpa um pedido em andamento
      return
    }
    if (atual.cancelamentoSolicitadoEm) throw new ValidacaoRegistro('Já existe um pedido de cancelamento em andamento para este contrato.')
    db.prepare('UPDATE contratos SET cancelamento_solicitado_em = ?, cancelamento_pedido_motivo = ? WHERE id = ?').run(d.data, motivo, contrato.id)
    historicoContrato(db, contrato.id, 'cancelamento_solicitado', d.data, motivo)
  })()
  return { clienteId: contrato.clienteId, clienteNome, clienteCriado: false, contratoId: contrato.id, anexados: 0, falhas: [] }
}

function pedidoPendente(db: Db, contratoId: unknown): Contrato {
  const { contrato } = contratoDeClienteAtivo(db, contratoId)
  if (contrato.situacao !== 'ativo' || !contrato.cancelamentoSolicitadoEm) throw new ValidacaoRegistro('Este contrato não tem pedido de cancelamento em andamento.')
  return contrato
}

/** A seguradora confirmou: cancela com a data informada e o motivo (vazio = o motivo do pedido). */
export function confirmarCancelamento(db: Db, contratoId: number, data: string, motivo: string | undefined, hoje: string): void {
  exigirDia(hoje)
  if (!dataISOValida(data)) throw new ValidacaoRegistro('Data do cancelamento inválida.')
  db.transaction(() => {
    const c = pedidoPendente(db, contratoId)
    cancelarContrato(db, c.id, data, texto(motivo) || c.cancelamentoPedidoMotivo || '')
  })()
}

/** Desistiu do pedido: o contrato segue ativo, sem pedido; fica no histórico. */
export function desistirCancelamento(db: Db, contratoId: number, hoje: string): void {
  exigirDia(hoje)
  db.transaction(() => {
    const c = pedidoPendente(db, contratoId)
    db.prepare('UPDATE contratos SET cancelamento_solicitado_em = NULL, cancelamento_pedido_motivo = NULL WHERE id = ?').run(c.id)
    historicoContrato(db, c.id, 'cancelamento_desistido', hoje, c.cancelamentoPedidoMotivo ?? null)
  })()
}

/** Pedidos de cancelamento em andamento (contratos ativos de clientes fora da Lixeira), o mais antigo primeiro. Filtros: nome e produto. */
export function listarPedidosCancelamento(db: Db, filtro: FiltroCancelados = {}): ItemPedidoCancelamento[] {
  const linhas = db.prepare(
    `SELECT c.id, c.cliente_id, cl.nome, c.produto, c.seguradora, c.cancelamento_solicitado_em, c.cancelamento_pedido_motivo
       FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL AND c.situacao = 'ativo' AND c.cancelamento_solicitado_em IS NOT NULL`
  ).all() as {
    id: number; cliente_id: number; nome: string; produto: Produto; seguradora: string
    cancelamento_solicitado_em: string; cancelamento_pedido_motivo: string | null
  }[]
  return linhas
    .map((l): ItemPedidoCancelamento => ({
      contratoId: l.id, clienteId: l.cliente_id, clienteNome: l.nome, produto: l.produto, seguradora: l.seguradora,
      solicitadoEm: l.cancelamento_solicitado_em, motivo: l.cancelamento_pedido_motivo
    }))
    .filter((i) => (!filtro.produto || i.produto === filtro.produto) && (!filtro.texto || contemTexto(i.clienteNome, filtro.texto)))
    .sort((a, b) => a.solicitadoEm.localeCompare(b.solicitadoEm) || a.contratoId - b.contratoId)
}
