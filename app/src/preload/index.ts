import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '@/shared/api'

const chamar =
  (canal: keyof Api) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`api:${canal}`, ...args)

const api: Api = {
  estadoInicial: chamar('estadoInicial') as Api['estadoInicial'],
  criarAcesso: chamar('criarAcesso') as Api['criarAcesso'],
  entrar: chamar('entrar') as Api['entrar'],
  entrarComCodigo: chamar('entrarComCodigo') as Api['entrarComCodigo'],
  trocarSenha: chamar('trocarSenha') as Api['trocarSenha'],
  listarClientes: chamar('listarClientes') as Api['listarClientes'],
  obterCliente: chamar('obterCliente') as Api['obterCliente'],
  criarCliente: chamar('criarCliente') as Api['criarCliente'],
  atualizarCliente: chamar('atualizarCliente') as Api['atualizarCliente'],
  buscarDuplicado: chamar('buscarDuplicado') as Api['buscarDuplicado'],
  moverParaLixeira: chamar('moverParaLixeira') as Api['moverParaLixeira'],
  listarLixeira: chamar('listarLixeira') as Api['listarLixeira'],
  restaurarCliente: chamar('restaurarCliente') as Api['restaurarCliente'],
  listarContratos: chamar('listarContratos') as Api['listarContratos'],
  criarContrato: chamar('criarContrato') as Api['criarContrato'],
  cancelarContrato: chamar('cancelarContrato') as Api['cancelarContrato'],
  reativarContrato: chamar('reativarContrato') as Api['reativarContrato'],
  listarRenovaveis: chamar('listarRenovaveis') as Api['listarRenovaveis'],
  marcarRenovacao: chamar('marcarRenovacao') as Api['marcarRenovacao'],
  renovar: chamar('renovar') as Api['renovar'],
  contarInicio: chamar('contarInicio') as Api['contarInicio'],
  listarBeneficiarios: chamar('listarBeneficiarios') as Api['listarBeneficiarios'],
  adicionarBeneficiario: chamar('adicionarBeneficiario') as Api['adicionarBeneficiario'],
  darSaidaBeneficiario: chamar('darSaidaBeneficiario') as Api['darSaidaBeneficiario'],
  escolherPdf: chamar('escolherPdf') as Api['escolherPdf'],
  anexarPdf: chamar('anexarPdf') as Api['anexarPdf'],
  listarDocumentos: chamar('listarDocumentos') as Api['listarDocumentos'],
  abrirPdf: chamar('abrirPdf') as Api['abrirPdf'],
  abrirPastaCliente: chamar('abrirPastaCliente') as Api['abrirPastaCliente'],
  escolherPdfs: chamar('escolherPdfs') as Api['escolherPdfs'],
  sugerirClientes: chamar('sugerirClientes') as Api['sugerirClientes'],
  criarOrcamentoRapido: chamar('criarOrcamentoRapido') as Api['criarOrcamentoRapido'],
  listarCotacoes: chamar('listarCotacoes') as Api['listarCotacoes'],
  criarCotacao: chamar('criarCotacao') as Api['criarCotacao'],
  mudarEtapaCotacao: chamar('mudarEtapaCotacao') as Api['mudarEtapaCotacao'],
  alterarRetornoCotacao: chamar('alterarRetornoCotacao') as Api['alterarRetornoCotacao'],
  fecharCotacao: chamar('fecharCotacao') as Api['fecharCotacao'],
  listarDocumentosCotacao: chamar('listarDocumentosCotacao') as Api['listarDocumentosCotacao'],
  abrirSinistro: chamar('abrirSinistro') as Api['abrirSinistro'],
  mudarSituacaoSinistro: chamar('mudarSituacaoSinistro') as Api['mudarSituacaoSinistro'],
  listarSinistros: chamar('listarSinistros') as Api['listarSinistros'],
  listarSinistrosDoContrato: chamar('listarSinistrosDoContrato') as Api['listarSinistrosDoContrato'],
  listarDocumentosSinistro: chamar('listarDocumentosSinistro') as Api['listarDocumentosSinistro'],
  listarCancelados: chamar('listarCancelados') as Api['listarCancelados'],
  obterEstadoBackup: chamar('obterEstadoBackup') as Api['obterEstadoBackup'],
  fazerBackupAgora: chamar('fazerBackupAgora') as Api['fazerBackupAgora'],
  escolherPastaExterna: chamar('escolherPastaExterna') as Api['escolherPastaExterna'],
  removerPastaExterna: chamar('removerPastaExterna') as Api['removerPastaExterna'],
  listarBackups: chamar('listarBackups') as Api['listarBackups'],
  restaurarBackup: chamar('restaurarBackup') as Api['restaurarBackup'],
  listarBackupsSemBanco: chamar('listarBackupsSemBanco') as Api['listarBackupsSemBanco'],
  restaurarSemBanco: chamar('restaurarSemBanco') as Api['restaurarSemBanco'],
  escolherPastaImportacao: chamar('escolherPastaImportacao') as Api['escolherPastaImportacao'],
  analisarImportacao: chamar('analisarImportacao') as Api['analisarImportacao'],
  executarImportacao: chamar('executarImportacao') as Api['executarImportacao']
}

contextBridge.exposeInMainWorld('api', api)
