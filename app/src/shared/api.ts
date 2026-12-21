import type { ItemRelatorioGerado, RelatorioMensal, ResultadoGerarRelatorio } from './relatorio'
import type {
  EdicaoBeneficiario, FiltroPlanosSaude, ItemPlanoSaude, MovimentoSaude, ResumoPlanosSaude,
  Beneficiario, Cliente, ContagemInicio, Contrato, ContratoFicha, Documento, FiltroClientes, ItemLixeira, NovoBeneficiario, NovoCliente,
  Cotacao, Etapa, FiltroCancelados, FiltroCotacoes, FiltroLixeira, FiltroRenovacoes, FiltroSinistros, ItemCotacao, NovaCotacao, ItemRenovacao, ItemSinistro, ItemCancelado, NovoSinistro, Sinistro, SituacaoSinistro, NovaVigencia, NovoContrato, NovoDocumento, NovoOrcamentoRapido, PdfEscolhido, PlanoImportacao, ResultadoOrcamentoRapido, ResultadoBuscaRapida, ResultadoSugestoes, ResultadoImportacao, SecaoAtencao, ResumoCliente, SituacaoRenovacao,
  ConclusaoRenovacao, DadosContratoFechado, ItemPedidoCancelamento, RegistroCancelamento, RegistroCotacao, RegistroRenovacao,
  RegistroSinistro, ResultadoRegistro
} from './tipos'

/**
 * chaves_ausentes: chaves.json não existe (o banco existe); chaves_invalidas: existe mas está estragado;
 * atualizacao_falhou: o banco é de uma versão antiga e a cópia de segurança antes de atualizar falhou (nada mudou)
 */
export type MotivoEntrada = 'senha_incorreta' | 'banco_ilegivel' | 'chaves_invalidas' | 'chaves_ausentes' | 'atualizacao_falhou'

export type ResultadoEntrada = { ok: true } | { ok: false; motivo: MotivoEntrada }

export type ResultadoEntradaCodigo =
  | { ok: true }
  | { ok: false; motivo: 'codigo_incorreto' | 'senha_curta' | 'banco_ilegivel' | 'chaves_invalidas' | 'chaves_ausentes' | 'atualizacao_falhou' }

export type ResultadoTrocaSenha =
  | { ok: true }
  | { ok: false; motivo: 'senha_incorreta' | 'senha_curta' | 'chaves_invalidas' | 'chaves_ausentes' }

export const SENHA_MINIMA = 8

// ---- Backup ----
/** Carimbo de backup: AAAA-MM-DD-HHMM (hora local). */
export type Carimbo = string

export interface ResultadoBackup {
  /** cópia do banco gravada e conferida na pasta Backups deste computador */
  local: boolean
  /** cópia do banco gravada e conferida no disco externo (false se não há disco configurado ou conectado) */
  externo: boolean
  /** a cópia local abriu com a chave e passou no PRAGMA integrity_check */
  conferido: boolean
  /** nome do arquivo do banco (rassan-AAAA-MM-DD-HHMM.db) */
  arquivo: string
  /** PDFs copiados para o espelho (local + externo) e quantos não puderam ser copiados */
  pdfsCopiados: number
  falhasPdf: number
  /** problemas não fatais, em português (ex.: cópia velha que não pôde ser apagada) */
  avisos: string[]
  /** por que o externo não foi feito: nenhum disco configurado, disco não encontrado, ou a cópia falhou; null se deu certo */
  externoMotivo: 'sem_disco' | 'desconectado' | 'falhou' | null
}

export interface FalhaBackup {
  mensagem: string
  /** AAAA-MM-DDTHH:MM local */
  quando: string
}

export interface EstadoBackup {
  ultimoLocal: Carimbo | null
  ultimoExterno: Carimbo | null
  /** pasta do disco externo configurada, ou null */
  pastaExterna: string | null
  externoConectado: boolean
  /** disco configurado e (nunca recebeu cópia ou está há mais de 7 dias sem cópia) */
  externoAtrasado: boolean
  diasSemExterno: number | null
  /** dias desde o último backup local (carimbos no futuro são ignorados) */
  diasSemLocal: number | null
  /** último backup local com mais de 2 dias */
  localAtrasado: boolean
  /** última falha do backup automático (12h30 ou ao fechar), em memória; some quando um backup dá certo */
  ultimaFalha: FalhaBackup | null
}

export interface ItemBackup {
  /** "local:AAAA-MM-DD-HHMM", "externo:..." ou "antes:..." — é isto que se manda para restaurarBackup */
  id: string
  carimbo: Carimbo
  /** local = pasta Backups; externo = disco externo; antes = estado salvo antes de uma restauração */
  origem: 'local' | 'externo' | 'antes'
}

/** Senha ou código de recuperação, para desbloquear a chave na tela de entrada. */
export type SegredoAcesso = { tipo: 'senha' | 'codigo'; valor: string }

export interface ListaSemBanco {
  /** false se chaves.json falta ou está estragado: então só aparecem conjuntos com cópia das chaves */
  temChaves: boolean
  itens: ItemBackup[]
}

export type ResultadoRestaurarSemBanco =
  | { ok: true }
  | { ok: false; motivo: 'senha_incorreta' | 'codigo_incorreto' | 'sem_chaves' | 'chaves_invalidas' }

export type ResultadoPastaExterna = { ok: true; estado: EstadoBackup } | { ok: false; motivo: 'cancelado' | 'pasta_invalida' }

/** Contrato único entre main (ipc) e renderer (window.api). Tarefas futuras estendem esta interface. */
export interface Api {
  estadoInicial(): Promise<'primeiro_acesso' | 'bloqueado'>
  criarAcesso(senha: string): Promise<{ codigoRecuperacao: string }>
  entrar(senha: string): Promise<ResultadoEntrada>
  entrarComCodigo(codigo: string, novaSenha: string): Promise<ResultadoEntradaCodigo>
  trocarSenha(atual: string, nova: string): Promise<ResultadoTrocaSenha>
  // Clientes e Lixeira. `hoje` é AAAA-MM-DD local (hojeISO). As operações da Lixeira usam o "hoje" do main.
  /** Filtros vazios não filtram. `hoje` só importa para os filtros de vencimento. */
  listarClientes(filtro: FiltroClientes, hoje: string): Promise<ResumoCliente[]>
  /** Busca do topo do programa: até 8 clientes (nome, CPF/CNPJ, telefone, e-mail ou placa), com documento parcial e produtos ativos. */
  buscaRapida(texto: string, hoje: string): Promise<ResultadoBuscaRapida[]>
  /** Seguradoras que existem nos contratos (para o filtro das telas). */
  listarSeguradoras(): Promise<string[]>
  obterCliente(id: number): Promise<Cliente | null>
  criarCliente(dados: NovoCliente): Promise<Cliente>
  atualizarCliente(id: number, dados: NovoCliente): Promise<Cliente>
  /** Outro cliente com o mesmo CPF/CNPJ (só dígitos), ou null. `ignorarId` serve para a edição. */
  buscarDuplicado(documento: string, ignorarId?: number): Promise<Cliente | null>
  moverParaLixeira(id: number): Promise<void>
  /** Todos os que estão na Lixeira, ou só os que casam com o nome (`filtro.texto`). */
  listarLixeira(filtro?: FiltroLixeira): Promise<ItemLixeira[]>
  restaurarCliente(id: number): Promise<void>
  // Contratos e beneficiários. Datas AAAA-MM-DD. Erros de validação chegam como Error com mensagem em pt-BR.
  listarContratos(clienteId: number, hoje: string): Promise<ContratoFicha[]>
  criarContrato(dados: NovoContrato): Promise<Contrato>
  cancelarContrato(id: number, data: string, motivo: string): Promise<void>
  reativarContrato(id: number): Promise<void>
  listarBeneficiarios(contratoId: number): Promise<Beneficiario[]>
  adicionarBeneficiario(contratoId: number, b: NovoBeneficiario): Promise<void>
  darSaidaBeneficiario(id: number, data: string): Promise<void>
  atualizarBeneficiario(id: number, dados: EdicaoBeneficiario): Promise<void>
  /** planos de saúde: uma linha por contrato, com vidas, mensalidade e aniversário (reajuste) */
  listarPlanosSaude(filtro: FiltroPlanosSaude | undefined, hoje: string): Promise<ItemPlanoSaude[]>
  resumoSaude(hoje: string): Promise<ResumoPlanosSaude>
  /** entradas e saídas de beneficiários no mês AAAA-MM */
  movimentoSaude(mes: string, hoje: string): Promise<MovimentoSaude>
  // PDFs. O renderer só manda ids; o caminho do arquivo a anexar vem da caixa de diálogo (`escolherPdf`).
  /** Abre a caixa "Escolher arquivo" (só PDF). Devolve o caminho ou null se cancelou. */
  escolherPdf(): Promise<string | null>
  anexarPdf(dados: NovoDocumento): Promise<Documento>
  listarDocumentos(clienteId: number): Promise<Documento[]>
  abrirPdf(documentoId: number): Promise<void>
  abrirPastaCliente(clienteId: number): Promise<void>
  // Novo orçamento (fluxo rápido). O renderer só recebe nome + código de uso único dos PDFs; o caminho fica no main.
  /** Abre a caixa "Escolher arquivos" (vários PDFs). Lista vazia se cancelou. Só depois de entrar. */
  escolherPdfs(): Promise<PdfEscolhido[]>
  /** Clientes (fora da Lixeira) cujo nome contém o texto; avisa se há um na Lixeira com o mesmo nome. */
  sugerirClientes(texto: string): Promise<ResultadoSugestoes>
  /**
   * Cliente (existente ou novo só com o nome) + cotação + PDFs numa só ação. `hoje` vem do renderer (useHoje).
   * Se um PDF falhar a cotação fica salva e o resultado lista os que falharam. Recusa nome igual ao de cliente existente
   * sem `criarOutro`.
   */
  criarOrcamentoRapido(dados: NovoOrcamentoRapido, hoje: string): Promise<ResultadoOrcamentoRapido>
  // Registro rápido (já feito ou em aberto). PDFs são códigos de `escolherPdfs`; `hoje` vem do renderer (useHoje) e é conferido.
  // Só depois de entrar. Cada um grava numa transação; PDF que falha não desfaz o registro e volta em `falhas`.
  /** Cotação com cliente novo (nome + contato opcional) ou já cadastrado: em aberto, já fechada (contrato + PDF) ou perdida. */
  registrarCotacao(dados: RegistroCotacao, hoje: string): Promise<ResultadoRegistro>
  /** "Fechou": fecha uma cotação em aberto com o contrato e os PDFs (PDF obrigatório se a cotação ainda não tem). */
  concluirCotacao(id: number, dados: { contrato: DadosContratoFechado; pdfs?: string[] }, hoje: string): Promise<ResultadoRegistro>
  /** Renovação já feita (nova vigência) ou em andamento (aguardando cliente / em negociação, anotação e retorno). */
  registrarRenovacao(dados: RegistroRenovacao, hoje: string): Promise<ResultadoRegistro>
  /** Conclui uma renovação: renovada (nova vigência + PDFs) ou não renovou. */
  concluirRenovacao(contratoId: number, dados: ConclusaoRenovacao, hoje: string): Promise<ResultadoRegistro>
  /** Sinistro já com a situação em que está (aberto, em análise, pago, negado, encerrado), PDFs opcionais. */
  registrarSinistro(dados: RegistroSinistro, hoje: string): Promise<ResultadoRegistro>
  /** Já cancelado ou pedido em andamento (contrato continua ativo até confirmar). */
  registrarCancelamento(dados: RegistroCancelamento, hoje: string): Promise<ResultadoRegistro>
  /** A seguradora confirmou o pedido: cancela com a data; motivo vazio = o do pedido. */
  confirmarCancelamento(contratoId: number, data: string, motivo: string | undefined, hoje: string): Promise<void>
  /** Desistiu do pedido: o contrato segue ativo. */
  desistirCancelamento(contratoId: number, hoje: string): Promise<void>
  listarPedidosCancelamento(filtro?: FiltroCancelados): Promise<ItemPedidoCancelamento[]>
  // Início e Renovações. `hoje` vem do relógio local do renderer (useHoje); o main não lê o relógio para listar/contar.
  listarRenovaveis(hoje: string, filtro?: FiltroRenovacoes): Promise<ItemRenovacao[]>
  marcarRenovacao(contratoId: number, situacao: SituacaoRenovacao): Promise<void>
  renovar(contratoId: number, nova: NovaVigencia): Promise<Contrato>
  contarInicio(hoje: string): Promise<ContagemInicio>
  /** "O que precisa de atenção" do Início: seções na ordem de prioridade, sem as vazias, até 5 itens cada. */
  listarAtencao(hoje: string): Promise<SecaoAtencao[]>
  // Cotações. O sistema só registra pedido, andamento e PDFs (a cotação é feita fora). Erros chegam em pt-BR.
  listarCotacoes(hoje: string, filtro?: FiltroCotacoes): Promise<ItemCotacao[]>
  criarCotacao(dados: NovaCotacao): Promise<Cotacao>
  mudarEtapaCotacao(id: number, etapa: Etapa, motivo?: string): Promise<void>
  alterarRetornoCotacao(id: number, retornarEm: string): Promise<void>
  /** Cria o contrato (mesmas regras de criarContrato), fecha a cotação e liga os PDFs dela ao contrato. */
  fecharCotacao(id: number, contrato: NovoContrato): Promise<Contrato>
  listarDocumentosCotacao(id: number): Promise<Documento[]>
  // Sinistros e Cancelamentos. Datas AAAA-MM-DD; o main usa o relógio local ("hoje") para validar e para o histórico.
  abrirSinistro(dados: NovoSinistro): Promise<Sinistro>
  mudarSituacaoSinistro(id: number, situacao: SituacaoSinistro): Promise<void>
  listarSinistros(filtro?: FiltroSinistros): Promise<ItemSinistro[]>
  listarSinistrosDoContrato(contratoId: number): Promise<Sinistro[]>
  listarDocumentosSinistro(id: number): Promise<Documento[]>
  /** Cancelados e "não renovou". Reativar usa `reativarContrato` (cancelado) ou `marcarRenovacao(id, 'sem_contato')`. */
  listarCancelados(filtro?: FiltroCancelados): Promise<ItemCancelado[]>
  // Backup e restauração. O renderer nunca manda caminhos: a pasta externa vem da caixa de diálogo do main
  // e a restauração recebe só o id de um item de listarBackups.
  obterEstadoBackup(): Promise<EstadoBackup>
  fazerBackupAgora(): Promise<ResultadoBackup>
  escolherPastaExterna(): Promise<ResultadoPastaExterna>
  removerPastaExterna(): Promise<EstadoBackup>
  listarBackups(): Promise<ItemBackup[]>
  /** Guarda o estado atual, troca o banco pelo backup e reinicia o programa (não volta se der certo). */
  restaurarBackup(id: string): Promise<void>
  // Tela de entrada (banco ausente ou estragado). Só funcionam com o banco FECHADO; depois de entrar, use as de cima.
  listarBackupsSemBanco(): Promise<ListaSemBanco>
  /** Desbloqueia com senha ou código, guarda o estado atual, restaura e reinicia (não volta se der certo). */
  restaurarSemBanco(id: string, segredo: SegredoAcesso): Promise<ResultadoRestaurarSemBanco>
  // Importação das pastas antigas (só depois de entrar). As pastas vêm da caixa de diálogo do main; o renderer
  // nunca manda caminhos: só recebe o plano para conferir e devolve o código da conferência para executar.
  /** Abre a caixa de escolher pasta. Devolve o caminho (só para mostrar) ou null se cancelou. */
  escolherPastaImportacao(qual: 'orcamentos' | 'boletos'): Promise<string | null>
  /** Lê as duas pastas escolhidas (sem alterar nada) e devolve o plano e o código da conferência (uso único). */
  analisarImportacao(): Promise<{ token: string; plano: PlanoImportacao }>
  /** Copia os PDFs do plano conferido. Recusa se o código não for o da última conferência ou se as pastas mudaram. */
  executarImportacao(token: string): Promise<ResultadoImportacao>
  // Relatório mensal em PDF (só depois de entrar). O renderer manda mês, hoje e, para abrir, o nome de um relatório da lista; nunca caminhos.
  /** Prévia: o mesmo conteúdo do PDF. `mes` AAAA-MM; o mês corrente vai do dia 1 até `hoje`. */
  previaRelatorio(mes: string, hoje: string): Promise<RelatorioMensal>
  /** Gera e grava Relatório_AAAA-MM_<geradoEm>.pdf na pasta Relatórios (nunca sobrescreve). */
  gerarRelatorioPdf(mes: string, hoje: string): Promise<ResultadoGerarRelatorio>
  listarRelatorios(): Promise<ItemRelatorioGerado[]>
  /** `nome` precisa ser um dos devolvidos por listarRelatorios. */
  abrirRelatorio(nome: string): Promise<void>
  abrirPastaRelatorios(): Promise<void>
}
