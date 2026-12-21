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
  /** renovação em andamento: quando voltar a falar e anotação (só aparecem quando existem) */
  retornarEm?: string
  nota?: string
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

/** Situação do contrato, para filtrar clientes: ativo (em vigor), vencendo (até 30 dias), vencido (sem renovação) ou cancelado. */
export type SituacaoContratoFiltro = 'ativo' | 'vencendo' | 'vencido' | 'cancelado'
export const SITUACOES_CONTRATO_FILTRO: Record<SituacaoContratoFiltro, string> = {
  ativo: 'Ativo', vencendo: 'Vencendo em até 30 dias', vencido: 'Vencido', cancelado: 'Cancelado'
}

/**
 * Campos vazios não filtram. `produto`, `seguradora` e `situacaoContrato` valem para o MESMO contrato do cliente
 * (cliente com carro na Porto e moto na Azul não aparece em "Porto + Moto"). `texto`: nome, CPF/CNPJ, telefone, e-mail, placa.
 */
export interface FiltroClientes {
  texto?: string
  tipo?: TipoCliente
  vence30?: boolean
  produto?: Produto
  seguradora?: string
  situacaoContrato?: SituacaoContratoFiltro
  semContato?: boolean
}

export interface FiltroCotacoes {
  /** nome do cliente */
  texto?: string
  /** 'aberta' = nova, enviada ou aguardando (a tela mostra as três juntas como "Em aberto") */
  etapa?: Etapa | 'aberta'
  produto?: Produto
  origem?: OrigemCotacao
  /** seguradora de algum PDF da cotação ou do contrato em que ela fechou */
  seguradora?: string
  /** atrasado: retorno antes de hoje; pendente: retorno hoje ou antes (só cotações abertas) */
  retorno?: 'atrasado' | 'pendente'
}

export type FaixaRenovacao = 'vencido' | 'ate30' | 'de31a60'
/** 'sem_resposta': ninguém falou com o cliente ainda (sem contato) ou o cliente ainda não respondeu (aguardando). */
export type SituacaoRenovacaoFiltro = SituacaoRenovacao | 'sem_resposta'

export interface FiltroRenovacoes {
  texto?: string
  produto?: Produto
  seguradora?: string
  faixa?: FaixaRenovacao
  situacao?: SituacaoRenovacaoFiltro
}

export interface FiltroSinistros {
  /** nome do cliente, tipo ou descrição do sinistro */
  texto?: string
  /** 'andamento' = aberto + em análise; 'encerrados' = pago, negado e encerrado */
  situacao?: SituacaoSinistro | 'andamento' | 'encerrados'
  produto?: Produto
  seguradora?: string
}

export interface FiltroCancelados {
  texto?: string
  /** o filtro de tipo não vale para os pedidos em andamento */
  tipo?: 'cancelado' | 'nao_renovou'
  produto?: Produto
}

export interface FiltroLixeira {
  texto?: string
}

/** Sugestão da busca rápida do topo: documento já mascarado (CPF/CNPJ parcial) e produtos dos contratos ativos. */
export interface ResultadoBuscaRapida {
  id: number
  nome: string
  documento: string | null
  produtos: Produto[]
}

export type IdSecaoAtencao = 'sinistros' | 'cancelamentos' | 'vencidos' | 'ate30' | 'cotacoes' | 'de31a60' | 'saude'

export interface ItemAtencao {
  clienteId: number
  clienteNome: string
  produto: Produto
  /** frase curta: o que está pendente */
  motivo: string
  /** data que explica o motivo (ocorrência, fim da vigência, retorno, aniversário), ISO */
  data: string
  faixa: import('./dominio').FaixaVencimento | null
}

/** Seção do Início "O que precisa de atenção". `itens` tem no máximo 5; `total` é quantos existem de verdade. */
export interface SecaoAtencao {
  id: IdSecaoAtencao
  titulo: string
  total: number
  itens: ItemAtencao[]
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
  /** pedido de cancelamento em andamento (só aparece quando existe) */
  cancelamentoSolicitadoEm?: string
  cancelamentoPedidoMotivo?: string
  /** renovação em andamento: quando voltar a falar e anotação (só aparecem quando existem) */
  renovacaoRetornarEm?: string
  renovacaoNota?: string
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

/** Contrato para a ficha: com dias para vencer e faixa (selo) e, em planos de saúde, vidas ativas e totais. */
export interface ContratoFicha extends Contrato {
  dias: number
  faixa: import('./dominio').FaixaVencimento
  vidasAtivas: number | null
  /** só planos de saúde (calculado no main com `hoje`) */
  totaisSaude?: TotaisSaude | null
}

/** Totais de um plano de saúde em `hoje` (vidas ativas: entrou até hoje e não saiu, ou sai depois de hoje). */
export interface TotaisSaude {
  vidasAtivas: number
  titulares: number
  dependentes: number
  /** soma da mensalidade das vidas ativas; sem nenhum valor por vida, o prêmio do contrato; null se nada */
  mensalidade: number | null
  origemMensalidade: 'vidas' | 'premio' | null
  /** vidas ativas sem mensalidade informada */
  vidasSemValor: number
}

export interface Beneficiario {
  id: number
  contratoId: number
  nome: string
  nascimento: string | null
  parentesco: string | null
  entrada: string | null
  saida: string | null
  /** mensalidade desta vida, em reais (coluna REAL, como o prêmio); null = não informada */
  valorMensal: number | null
}

export interface NovoBeneficiario {
  nome: string
  nascimento?: string
  /** titular ou dependente */
  parentesco?: string
  entrada?: string
  /** número em reais (> 0, até 2 casas) ou texto em formato brasileiro ("1.234,56"); vazio = sem valor */
  valorMensal?: number | string | null
}

/** Edição de um beneficiário: campos ausentes ficam como estão; null/'' limpa (menos o nome). */
export interface EdicaoBeneficiario {
  nome?: string
  nascimento?: string | null
  parentesco?: string | null
  entrada?: string | null
  /** só para corrigir uma saída já registrada (dar saída continua sendo pelo botão próprio) */
  saida?: string | null
  valorMensal?: number | string | null
}

// ---- Planos de saúde ----
export type TipoPlanoSaude = 'individual' | 'familiar' | 'empresarial'
/** Faixa do aniversário (reajuste): até 30 dias = destaque; 31 a 60 = aviso. */
export type FaixaAniversario = 'ate30' | 'de31a60'
export type OrdemPlanosSaude = 'aniversario' | 'vidas' | 'nome'

export interface FiltroPlanosSaude {
  /** cliente/empresa ou operadora, sem acento nem caixa */
  texto?: string
  operadora?: string
  tipo?: TipoPlanoSaude
  /** 'ate60' = os dois juntos (atalho do Início) */
  faixa?: FaixaAniversario | 'ate60'
  empresariais?: boolean
  comVidas?: boolean
  /** cancelados ficam de fora, a não ser com isto */
  incluirCancelados?: boolean
  ordem?: OrdemPlanosSaude
}

/** Uma linha por contrato de plano de saúde. Totais calculados no main. */
export interface ItemPlanoSaude extends TotaisSaude {
  contratoId: number
  clienteId: number
  clienteNome: string
  clienteTipo: TipoCliente
  /** operadora do plano (ou a seguradora do contrato, se a operadora não foi preenchida) */
  operadora: string
  tipoPlano: TipoPlanoSaude | null
  situacao: SituacaoContrato
  numeroApolice: string | null
  /** data guardada no contrato (campo aniversário) */
  aniversario: string | null
  proximoAniversario: string | null
  diasAniversario: number | null
  faixaAniversario: FaixaAniversario | null
  fimVigencia: string
}

export interface ResumoPlanosSaude {
  contratos: number
  vidasAtivas: number
  mensalidadeTotal: number
  /** aniversários (reajuste) de hoje até 60 dias */
  aniversarios60: number
  /** mês corrente (AAAA-MM) */
  mes: string
  entradasMes: number
  saidasMes: number
  operadoras: string[]
}

export interface ItemMovimentoSaude {
  beneficiarioId: number
  nome: string
  contratoId: number
  clienteId: number
  clienteNome: string
  operadora: string
  parentesco: string | null
  data: string
  tipo: 'entrada' | 'saida'
}

export interface MovimentoSaude {
  mes: string
  entradas: ItemMovimentoSaude[]
  saidas: ItemMovimentoSaude[]
  /** entradas menos saídas */
  variacao: number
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

// ---- Registro rápido (já feito ou em aberto) ----
/** Em aberto = enviada ao cliente, esperando resposta (a etapa 'nova' não é mais usada ao criar). */
export type ComoCotacao = 'aberta' | 'fechada' | 'perdida'
export const COMO_COTACAO: Record<ComoCotacao, string> = { aberta: 'Em aberto', fechada: 'Já fechada', perdida: 'Perdida' }

/** Dados do contrato quando a cotação já fechou (cliente e produto vêm da cotação). */
export interface DadosContratoFechado {
  seguradora: string
  inicio?: string
  fim: string
  premio?: number
  numeroApolice?: string
  camposProduto?: Record<string, string>
}

/**
 * Registrar cotação. Cliente: `clienteId` (já cadastrado) ou `nome` (+ `contato` opcional, telefone ou e-mail) para um novo.
 * `pdfs`: códigos de `escolherPdfs` (no main-puro, caminhos). Fechada exige PDF e contrato; perdida exige motivo.
 */
export interface RegistroCotacao {
  clienteId?: number
  nome?: string
  /** telefone ou e-mail do cliente novo (opcional) */
  contato?: string
  criarOutro?: boolean
  produto: Produto
  seguradora?: string
  origem?: OrigemCotacao
  como: ComoCotacao
  /** em aberto: padrão hoje + 3 dias */
  retornarEm?: string
  contrato?: DadosContratoFechado
  motivo?: string
  pdfs?: string[]
}

/** Resultado de um registro: o que foi gravado e os PDFs que não puderam ser anexados (o registro fica salvo mesmo assim). */
export interface ResultadoRegistro {
  clienteId: number
  clienteNome: string
  clienteCriado: boolean
  cotacaoId?: number
  contratoId?: number
  sinistroId?: number
  anexados: number
  falhas: { nome: string; motivo: string }[]
}

/** Situações de uma renovação ainda em andamento. */
export type SituacaoRenovacaoAndamento = Extract<SituacaoRenovacao, 'aguardando_cliente' | 'em_negociacao'>

export type ConclusaoRenovacao =
  | { como: 'renovada'; nova: NovaVigencia; pdfs?: string[] }
  | { como: 'nao_renovou' }

export type RegistroRenovacao =
  | { contratoId: number; como: 'renovada'; nova: NovaVigencia; pdfs?: string[] }
  | { contratoId: number; como: 'andamento'; situacao: SituacaoRenovacaoAndamento; nota?: string; retornarEm?: string }

export interface RegistroSinistro {
  contratoId: number
  /** data da ocorrência */
  data: string
  tipo: string
  descricao?: string
  /** aberto ou em análise (fica na lista) ou já encerrado (pago, negado, encerrado) */
  situacao: SituacaoSinistro
  pdfs?: string[]
}

/** 'cancelado' = já cancelado; 'pedido' = pedido feito, esperando a seguradora confirmar (o contrato continua ativo). */
export interface RegistroCancelamento {
  contratoId: number
  data: string
  motivo: string
  como: 'cancelado' | 'pedido'
}

/** Pedido de cancelamento em andamento (tela Cancelamentos). */
export interface ItemPedidoCancelamento {
  contratoId: number
  clienteId: number
  clienteNome: string
  produto: Produto
  seguradora: string
  solicitadoEm: string
  motivo: string | null
}
