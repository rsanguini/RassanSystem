// Tipos de domínio e listas (pt-BR). Datas são sempre strings ISO AAAA-MM-DD.

export type Produto =
  | 'automovel' | 'celular' | 'residencial' | 'vida' | 'viagem'
  | 'empresarial' | 'condominios' | 'risco_engenharia' | 'convenios_saude' | 'servicos'

export const PRODUTOS: { id: Produto; rotulo: string }[] = [
  { id: 'automovel', rotulo: 'Automóvel' },
  { id: 'celular', rotulo: 'Celular' },
  { id: 'residencial', rotulo: 'Residencial' },
  { id: 'vida', rotulo: 'Vida' },
  { id: 'viagem', rotulo: 'Viagem' },
  { id: 'empresarial', rotulo: 'Empresarial' },
  { id: 'condominios', rotulo: 'Condomínios' },
  { id: 'risco_engenharia', rotulo: 'Risco de engenharia' },
  { id: 'convenios_saude', rotulo: 'Convênios médicos e saúde' },
  { id: 'servicos', rotulo: 'Serviços' }
]

export type TipoDocumento = 'cotacao' | 'apolice' | 'proposta' | 'boleto' | 'outro'
export const TIPOS_DOCUMENTO: Record<TipoDocumento, string> = {
  cotacao: 'Cotação', apolice: 'Apólice', proposta: 'Proposta', boleto: 'Boleto', outro: 'Outro'
}

export type SituacaoRenovacao =
  | 'sem_contato' | 'aguardando_cliente' | 'em_negociacao' | 'renovado' | 'nao_renovou'
export const SITUACOES_RENOVACAO: Record<SituacaoRenovacao, string> = {
  sem_contato: 'Sem contato',
  aguardando_cliente: 'Aguardando cliente',
  em_negociacao: 'Em negociação',
  renovado: 'Renovado',
  nao_renovou: 'Não renovou'
}

export type Etapa = 'nova' | 'enviada' | 'aguardando' | 'fechada' | 'perdida'
export const ETAPAS: Record<Etapa, string> = {
  nova: 'Nova', enviada: 'Enviada', aguardando: 'Aguardando', fechada: 'Fechada', perdida: 'Perdida'
}

export type OrigemCotacao = 'whatsapp' | 'instagram' | 'indicacao'
export const ORIGENS_COTACAO: Record<OrigemCotacao, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', indicacao: 'Indicação'
}

export type SituacaoSinistro = 'aberto' | 'em_analise' | 'pago' | 'negado' | 'encerrado'
export const SITUACOES_SINISTRO: Record<SituacaoSinistro, string> = {
  aberto: 'Aberto', em_analise: 'Em análise', pago: 'Pago', negado: 'Negado', encerrado: 'Encerrado'
}

export interface ItemRenovacao {
  contratoId: number
  clienteNome: string
  produto: Produto
  seguradora: string
  /** fim da vigência, ISO AAAA-MM-DD */
  fim: string
  situacao: SituacaoRenovacao
}

export type TipoCliente = 'pessoa' | 'empresa'

export interface Cliente {
  id: number
  nome: string
  tipo: TipoCliente
  documento: string | null
  telefone: string | null
  email: string | null
  observacao: string | null
  criadoEm: string
  apagadoEm: string | null
}

/** Dados do cadastro: só nome e um contato (telefone ou e-mail) são obrigatórios. */
export interface NovoCliente {
  tipo: TipoCliente
  nome: string
  documento?: string
  telefone?: string
  email?: string
  observacao?: string
}

export interface FiltroClientes {
  texto?: string
  tipo?: TipoCliente
  vence30?: boolean
}

export interface ResumoCliente {
  id: number
  nome: string
  tipo: TipoCliente
  documento: string | null
  telefone: string | null
  /** fim mais próximo entre os contratos ativos (pode estar vencido); null se não há contrato ativo */
  proximoVencimento: string | null
  faixa: import('./dominio').FaixaVencimento | null
}

export interface ItemLixeira {
  id: number
  nome: string
  tipo: TipoCliente
  apagadoEm: string
  /** dias que faltam para a remoção definitiva (90 menos os dias passados) */
  diasRestantes: number
}

export const DIAS_LIXEIRA = 90
