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

/** Cotação registrada (pedido e andamento; a cotação em si é feita fora do sistema). */
export interface Cotacao {
  id: number
  clienteId: number
  produto: Produto
  origem: OrigemCotacao
  etapa: Etapa
  /** quando retornar ao cliente, ISO AAAA-MM-DD */
  retornarEm: string | null
  motivoPerda: string | null
  /** contrato criado ao fechar */
  contratoId: number | null
  criadoEm: string
}

export interface NovaCotacao {
  clienteId: number
  produto: Produto
  origem: OrigemCotacao
  /** padrão: hoje + 3 dias */
  retornarEm?: string
}

export interface ItemCotacao extends Cotacao {
  clienteNome: string
  /** aberta (nova, enviada, aguardando) com retornarEm antes de hoje */
  atrasada: boolean
}

export type SituacaoSinistro = 'aberto' | 'em_analise' | 'pago' | 'negado' | 'encerrado'
export const SITUACOES_SINISTRO: Record<SituacaoSinistro, string> = {
  aberto: 'Aberto', em_analise: 'Em análise', pago: 'Pago', negado: 'Negado', encerrado: 'Encerrado'
}

/** Ocorrência ligada a um contrato (pode ser de um contrato cancelado: o fato aconteceu durante a vigência). */
export interface Sinistro {
  id: number
  contratoId: number
  /** data da ocorrência, ISO AAAA-MM-DD */
  data: string
  tipo: string
  situacao: SituacaoSinistro
  descricao: string | null
  criadoEm: string
}

export interface NovoSinistro {
  contratoId: number
  data: string
  tipo: string
  descricao?: string
}

/** Linha da tela Sinistros: o sinistro com o cliente e o seguro. */
export interface ItemSinistro extends Sinistro {
  clienteId: number
  clienteNome: string
  produto: Produto
  seguradora: string
}

/** Linha da tela Cancelamentos. `data` é o cancelamento ou, em "não renovou", o fim da vigência. */
export interface ItemCancelado {
  contratoId: number
  clienteId: number
  clienteNome: string
  produto: Produto
  seguradora: string
  tipo: 'cancelado' | 'nao_renovou'
  data: string
  /** só em "cancelado" */
  motivo: string | null
}

export interface ItemRenovacao {
  contratoId: number
  clienteId: number
  clienteNome: string
  produto: Produto
  seguradora: string
  /** fim da vigência, ISO AAAA-MM-DD */
  fim: string
  situacao: SituacaoRenovacao
}

export interface ContagemInicio {
  ate30: number
  de31a60: number
  vencidos: number
  cotacoesParaRetornar: number
}

export interface NovaVigencia {
  inicio: string
  fim: string
  premio?: number
  seguradora?: string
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
  /** sem telefone e sem e-mail: a lista mostra o selo "sem contato" */
  semContato: boolean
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

export type SituacaoContrato = 'ativo' | 'cancelado'

export interface Contrato {
  id: number
  clienteId: number
  produto: Produto
  seguradora: string
  numeroApolice: string | null
  inicio: string | null
  fim: string
  /** em reais (coluna REAL do banco), >= 0 */
  premio: number | null
  formaPagamento: string | null
  situacao: SituacaoContrato
  situacaoRenovacao: SituacaoRenovacao
  canceladoEm: string | null
  motivoCancelamento: string | null
  camposProduto: Record<string, string>
  criadoEm: string
}

export interface NovoContrato {
  clienteId: number
  produto: Produto
  seguradora: string
  numeroApolice?: string
  /** opcional; se informado, não pode ser depois do fim */
  inicio?: string
  fim: string
  premio?: number
  formaPagamento?: string
  camposProduto?: Record<string, string>
}

/** Contrato para a ficha: com dias para vencer e faixa (selo) e, em planos de saúde, vidas ativas. */
export interface ContratoFicha extends Contrato {
  dias: number
  faixa: import('./dominio').FaixaVencimento
  vidasAtivas: number | null
}

export interface Beneficiario {
  id: number
  contratoId: number
  nome: string
  nascimento: string | null
  parentesco: string | null
  entrada: string | null
  saida: string | null
}

export interface NovoBeneficiario {
  nome: string
  nascimento?: string
  /** titular ou dependente */
  parentesco?: string
  entrada?: string
}

export interface Documento {
  id: number
  clienteId: number
  contratoId: number | null
  cotacaoId: number | null
  sinistroId: number | null
  tipo: TipoDocumento
  /** relativo à raiz das pastas dos clientes, sempre com "/" */
  caminhoRelativo: string
  nomeOriginal: string
  data: string | null
  seguradora: string | null
  criadoEm: string
}

/** Dados para anexar um PDF. `origem` é o caminho escolhido na caixa de diálogo do sistema. */
export interface NovoDocumento {
  clienteId: number
  contratoId?: number
  /** PDF de uma cotação: vai para a subpasta "Cotações" do cliente (não combina com contratoId) */
  cotacaoId?: number
  /** PDF de um sinistro: vai para a subpasta "Sinistros", só com tipo "outro" (não combina com contratoId nem cotacaoId) */
  sinistroId?: number
  origem: string
  tipo: TipoDocumento
  data: string
  seguradora: string
}

// ---- Orçamento rápido ----
/** PDF escolhido na caixa de diálogo do main: o renderer só vê o nome e um código de uso único (nunca o caminho). */
export interface PdfEscolhido {
  token: string
  nome: string
}

/** Cliente existente sugerido enquanto se digita o nome. */
export interface SugestaoCliente {
  id: number
  nome: string
  documento: string | null
  /** produto da cotação ou do contrato mais recente, para distinguir homônimos */
  produto: Produto | null
  /** o nome bate exatamente (sem acento, caixa nem espaços repetidos) com o digitado */
  exato: boolean
}

export interface ResultadoSugestoes {
  sugestoes: SugestaoCliente[]
  /** há um cliente na Lixeira com exatamente este nome (não é reutilizado) */
  naLixeira: boolean
}

/** Pedido do orçamento rápido. `pdfs` são os códigos de `escolherPdfs` (no main-puro, caminhos). */
export interface NovoOrcamentoRapido {
  /** cliente existente (escolhido na lista); vale mais que `nome` */
  clienteId?: number
  /** cliente novo: só o nome é gravado */
  nome?: string
  /** confirma criar outro cliente mesmo havendo um com o mesmo nome */
  criarOutro?: boolean
  produto: Produto
  /** opcional: entra no nome do arquivo */
  seguradora?: string
  /** padrão: WhatsApp */
  origem?: OrigemCotacao
  pdfs: string[]
}

export interface ResultadoOrcamentoRapido {
  clienteId: number
  clienteNome: string
  clienteCriado: boolean
  cotacaoId: number
  produto: Produto
  /** PDFs copiados e registrados */
  anexados: number
  /** PDFs que não foram anexados (a cotação fica salva mesmo assim) */
  falhas: { nome: string; motivo: string }[]
}

// ---- Importação das pastas antigas ----
export interface PdfParaImportar {
  /** caminho do PDF na pasta antiga (só leitura; o arquivo é copiado, nunca movido) */
  origem: string
  tipo: Extract<TipoDocumento, 'cotacao' | 'boleto'>
}

export interface ClienteParaImportar {
  nome: string
  pdfs: PdfParaImportar[]
}

export interface PlanoImportacao {
  clientes: ClienteParaImportar[]
  /** caminhos que não serão importados (não é PDF, atalho, solto na raiz, fundo demais, ilegível) */
  ignorados: string[]
}

export interface ResultadoImportacao {
  /** clientes novos criados */
  clientes: number
  /** PDFs copiados e registrados */
  pdfs: number
  /** PDFs que já estavam no cliente (mesmo conteúdo) e por isso não foram copiados de novo */
  repetidos: number
  /** nomes de clientes que estão na Lixeira: ficaram de fora (nada foi restaurado nem criado para eles) */
  naLixeira: string[]
  falhas: { origem: string; motivo: string }[]
}
