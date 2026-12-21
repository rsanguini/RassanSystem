import { app, dialog, ipcMain, shell } from 'electron'
import type { Api } from '@/shared/api'
import { criarServicoAcesso, type ServicoAcesso } from './acesso'
import { RAIZ_BACKUPS, RAIZ_CLIENTES, RAIZ_DADOS, RAIZ_RELATORIOS } from './config'
import { criarServicoRelatorios } from './relatorioServico'
import { imprimirHtmlEmPdf, RECURSOS_RELATORIO } from './relatorioImpressao'
import { criarServicoBackup, type ServicoBackup } from './servicoBackup'
import { agoraLocal } from '@/shared/data'
import { anexarPdf, caminhoDoDocumento, pastaDoCliente } from './arquivos'
import { listarDocumentos, listarDocumentosCotacao, listarDocumentosSinistro, obterDocumento } from './repos/documentos'
import { exigirHoje, limparFiltro } from './guardas'
import { hojeISO } from '@/shared/data'
import { achaDuplicado, atualizarCliente, buscaRapida, buscarClientes, criarCliente, obterCliente } from './repos/clientes'
import { listarAtencao } from './repos/atencao'
import { adicionarBeneficiario, atualizarBeneficiario, darSaidaBeneficiario, listarBeneficiarios } from './repos/beneficiarios'
import { listarPlanosSaude, movimentoSaude, resumoSaude } from './repos/saude'
import { cancelarContrato, criarContrato, listarContratos, listarSeguradoras, reativarContrato } from './repos/contratos'
import { contarInicio, listarRenovaveis, marcarRenovacao, renovar } from './repos/renovacoes'
import { alterarRetorno, criarCotacao, fecharCotacao, listarCotacoes, mudarEtapa } from './repos/cotacoes'
import {
  abrirSinistro, listarCancelados, listarSinistros, listarSinistrosDoContrato, mudarSituacaoSinistro
} from './repos/sinistros'
import { criarSessaoImportacao } from './importador'
import { criarServicoOrcamento } from './orcamentoIpc'
import { listarLixeira, moverParaLixeira, restaurarCliente } from './repos/lixeira'

export const CANAIS: (keyof Api)[] = [
  'estadoInicial', 'criarAcesso', 'entrar', 'entrarComCodigo', 'trocarSenha',
  'listarClientes', 'buscaRapida', 'listarSeguradoras', 'listarAtencao', 'obterCliente', 'criarCliente', 'atualizarCliente', 'buscarDuplicado',
  'moverParaLixeira', 'listarLixeira', 'restaurarCliente',
  'listarContratos', 'criarContrato', 'cancelarContrato', 'reativarContrato',
  'listarBeneficiarios', 'adicionarBeneficiario', 'darSaidaBeneficiario', 'atualizarBeneficiario',
  'listarPlanosSaude', 'resumoSaude', 'movimentoSaude',
  'escolherPdf', 'escolherPdfs', 'sugerirClientes', 'criarOrcamentoRapido',
  'registrarCotacao', 'concluirCotacao', 'registrarRenovacao', 'concluirRenovacao', 'registrarSinistro',
  'registrarCancelamento', 'confirmarCancelamento', 'desistirCancelamento', 'listarPedidosCancelamento', 'anexarPdf', 'listarDocumentos', 'abrirPdf', 'abrirPastaCliente',
  'listarRenovaveis', 'marcarRenovacao', 'renovar', 'contarInicio',
  'listarCotacoes', 'criarCotacao', 'mudarEtapaCotacao', 'alterarRetornoCotacao', 'fecharCotacao', 'listarDocumentosCotacao',
  'abrirSinistro', 'mudarSituacaoSinistro', 'listarSinistros', 'listarSinistrosDoContrato', 'listarDocumentosSinistro',
  'listarCancelados',
  'obterEstadoBackup', 'fazerBackupAgora', 'escolherPastaExterna', 'removerPastaExterna', 'listarBackups', 'restaurarBackup',
  'listarBackupsSemBanco', 'restaurarSemBanco',
  'escolherPastaImportacao', 'analisarImportacao', 'executarImportacao',
  'previaRelatorio', 'gerarRelatorioPdf', 'listarRelatorios', 'abrirRelatorio', 'abrirPastaRelatorios'
]

/** Registra a API no ipcMain e devolve o serviço de acesso (dono do Db aberto) e o de backup. */
export function registrarIpc(): { acesso: ServicoAcesso; backup: ServicoBackup } {
  const acesso = criarServicoAcesso(RAIZ_DADOS, { pastaBackups: RAIZ_BACKUPS, agora: () => agoraLocal() })
  const backup = criarServicoBackup({
    acesso, raizDados: RAIZ_DADOS, raizClientes: RAIZ_CLIENTES, pastaBackups: RAIZ_BACKUPS, agora: () => agoraLocal()
  })
  const db = () => acesso.obterDb()
  // antes de copiar qualquer PDF, um backup local conferido (senão a importação é recusada sem copiar nada)
  const importacao = criarSessaoImportacao({ db, raizClientes: RAIZ_CLIENTES, antesDeImportar: () => backup.fazerAgora() })
  // Só se anexa um caminho que a caixa de diálogo acabou de devolver (o renderer não escolhe caminhos sozinho).
  const escolhidos = new Set<string>()
  async function abrir(caminho: string): Promise<void> {
    const erro = await shell.openPath(caminho)
    if (erro) throw new Error('Não foi possível abrir. Confira se o arquivo ainda está na pasta.')
  }
  const orcamento = criarServicoOrcamento({
    db, raizClientes: RAIZ_CLIENTES, exigirAberto: () => backup.exigirAberto(),
    // vários PDFs de uma vez; o renderer só recebe nomes e códigos de uso único (nunca caminhos)
    escolherArquivos: async () => {
      const r = await dialog.showOpenDialog({
        title: 'Escolher PDFs', properties: ['openFile', 'multiSelections'], filters: [{ name: 'PDF', extensions: ['pdf'] }]
      })
      return r.canceled ? [] : r.filePaths
    }
  })
  const relatorios = criarServicoRelatorios({
    db, raiz: RAIZ_RELATORIOS, exigirAberto: () => backup.exigirAberto(), agora: () => agoraLocal(),
    imprimir: imprimirHtmlEmPdf, abrir, recursos: RECURSOS_RELATORIO
  })
  const api: Api = {
    ...acesso,
    previaRelatorio: relatorios.previa,
    gerarRelatorioPdf: relatorios.gerarPdf,
    listarRelatorios: relatorios.listar,
    abrirRelatorio: relatorios.abrir,
    abrirPastaRelatorios: relatorios.abrirPasta,
    escolherPdfs: orcamento.escolherPdfs,
    sugerirClientes: orcamento.sugerirClientes,
    criarOrcamentoRapido: orcamento.criarOrcamentoRapido,
    registrarCotacao: orcamento.registrarCotacao,
    concluirCotacao: orcamento.concluirCotacao,
    registrarRenovacao: orcamento.registrarRenovacao,
    concluirRenovacao: orcamento.concluirRenovacao,
    registrarSinistro: orcamento.registrarSinistro,
    registrarCancelamento: orcamento.registrarCancelamento,
    confirmarCancelamento: orcamento.confirmarCancelamento,
    desistirCancelamento: orcamento.desistirCancelamento,
    listarPedidosCancelamento: orcamento.listarPedidosCancelamento,
    listarClientes: async (f, hoje) => buscarClientes(db(), limparFiltro(f), exigirHoje(hoje)),
    buscaRapida: async (texto, hoje) => buscaRapida(db(), texto, exigirHoje(hoje)),
    listarSeguradoras: async () => listarSeguradoras(db()),
    listarAtencao: async (hoje) => listarAtencao(db(), exigirHoje(hoje)),
    obterCliente: async (id) => obterCliente(db(), id),
    criarCliente: async (d) => criarCliente(db(), d, hojeISO()),
    atualizarCliente: async (id, d) => atualizarCliente(db(), id, d, hojeISO()),
    buscarDuplicado: async (doc, ignorarId) => achaDuplicado(db(), doc, ignorarId),
    moverParaLixeira: async (id) => moverParaLixeira(db(), id, hojeISO()),
    listarLixeira: async (f) => listarLixeira(db(), hojeISO(), limparFiltro(f)),
    restaurarCliente: async (id) => restaurarCliente(db(), id, hojeISO()),
    listarContratos: async (clienteId, hoje) => listarContratos(db(), clienteId, hoje),
    criarContrato: async (d) => criarContrato(db(), d, hojeISO()),
    cancelarContrato: async (id, data, motivo) => cancelarContrato(db(), id, data, motivo),
    reativarContrato: async (id) => reativarContrato(db(), id, hojeISO()),
    listarRenovaveis: async (hoje, f) => listarRenovaveis(db(), exigirHoje(hoje), 60, limparFiltro(f)),
    marcarRenovacao: async (id, situacao) => marcarRenovacao(db(), id, situacao),
    renovar: async (id, nova) => renovar(db(), id, nova, hojeISO()),
    contarInicio: async (hoje) => contarInicio(db(), exigirHoje(hoje)),
    listarCotacoes: async (hoje, f) => listarCotacoes(db(), exigirHoje(hoje), limparFiltro(f)),
    criarCotacao: async (d) => criarCotacao(db(), d, hojeISO()),
    mudarEtapaCotacao: async (id, etapa, motivo) => mudarEtapa(db(), id, etapa, motivo, hojeISO()),
    alterarRetornoCotacao: async (id, retornarEm) => alterarRetorno(db(), id, retornarEm),
    fecharCotacao: async (id, contrato) => fecharCotacao(db(), id, contrato, hojeISO()),
    listarDocumentosCotacao: async (id) => listarDocumentosCotacao(db(), id),
    abrirSinistro: async (d) => abrirSinistro(db(), d, hojeISO()),
    mudarSituacaoSinistro: async (id, situacao) => mudarSituacaoSinistro(db(), id, situacao, hojeISO()),
    listarSinistros: async (f) => listarSinistros(db(), limparFiltro(f)),
    listarSinistrosDoContrato: async (contratoId) => listarSinistrosDoContrato(db(), contratoId),
    listarDocumentosSinistro: async (id) => listarDocumentosSinistro(db(), id),
    listarCancelados: async (f) => listarCancelados(db(), limparFiltro(f)),
    listarBeneficiarios: async (contratoId) => listarBeneficiarios(db(), contratoId),
    adicionarBeneficiario: async (contratoId, b) => adicionarBeneficiario(db(), contratoId, b, hojeISO()),
    darSaidaBeneficiario: async (id, data) => darSaidaBeneficiario(db(), id, data),
    atualizarBeneficiario: async (id, dados) => atualizarBeneficiario(db(), id, dados, hojeISO()),
    // planos de saúde: db() recusa antes de entrar; hoje vem do renderer e é conferido
    listarPlanosSaude: async (f, hoje) => listarPlanosSaude(db(), limparFiltro(f), exigirHoje(hoje)),
    resumoSaude: async (hoje) => resumoSaude(db(), exigirHoje(hoje)),
    movimentoSaude: async (mes, hoje) => movimentoSaude(db(), mes, exigirHoje(hoje)),
    escolherPdf: async () => {
      const r = await dialog.showOpenDialog({
        title: 'Escolher PDF', properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }]
      })
      if (r.canceled || r.filePaths.length === 0) return null
      escolhidos.add(r.filePaths[0])
      return r.filePaths[0]
    },
    anexarPdf: async (d) => {
      if (!escolhidos.has(d.origem)) throw new Error('Escolha o arquivo PDF de novo.')
      const doc = await anexarPdf(db(), RAIZ_CLIENTES, d)
      escolhidos.delete(d.origem)
      return doc
    },
    listarDocumentos: async (clienteId) => listarDocumentos(db(), clienteId),
    abrirPdf: async (documentoId) => {
      const d = obterDocumento(db(), documentoId)
      if (!d) throw new Error('Documento não encontrado.')
      await abrir(caminhoDoDocumento(RAIZ_CLIENTES, d.caminhoRelativo)) // recusa o que sair de RAIZ_CLIENTES
    },
    abrirPastaCliente: async (clienteId) => abrir(pastaDoCliente(db(), RAIZ_CLIENTES, clienteId)),
    obterEstadoBackup: async () => backup.estado(),
    fazerBackupAgora: async () => backup.fazerAgora(),
    // a pasta vem só da caixa de diálogo do main; o renderer nunca manda caminho
    escolherPastaExterna: async () => {
      backup.exigirAberto() // antes de entrar, nem abre a caixa de diálogo
      const r = await dialog.showOpenDialog({ title: 'Escolher disco externo', properties: ['openDirectory', 'createDirectory'] })
      if (r.canceled || r.filePaths.length === 0) return { ok: false, motivo: 'cancelado' }
      if (!backup.definirPastaExterna(r.filePaths[0])) return { ok: false, motivo: 'pasta_invalida' }
      return { ok: true, estado: backup.estado() }
    },
    removerPastaExterna: async () => backup.removerPastaExterna(),
    listarBackups: async () => backup.listar(),
    restaurarBackup: async (id) => {
      await backup.restaurar(id) // valida o id (sem caminhos), guarda o estado atual, troca o banco
      // não exercitado nos testes (sem Electron): reinicia para abrir o banco restaurado
      app.relaunch()
      app.exit(0)
    },
    // importação das pastas antigas: como os canais de backup, recusam antes de entrar (nem abrem a caixa de diálogo)
    escolherPastaImportacao: async (qual) => {
      backup.exigirAberto()
      if (qual !== 'orcamentos' && qual !== 'boletos') throw new Error('Pasta desconhecida.')
      const r = await dialog.showOpenDialog({
        title: qual === 'orcamentos' ? 'Escolher a pasta Orçamentos' : 'Escolher a pasta Boletos', properties: ['openDirectory']
      })
      if (r.canceled || r.filePaths.length === 0) return null
      importacao.definirPasta(qual, r.filePaths[0])
      return r.filePaths[0]
    },
    analisarImportacao: async () => {
      backup.exigirAberto()
      return importacao.analisar()
    },
    executarImportacao: async (token) => {
      backup.exigirAberto()
      return importacao.executar(token)
    },
    // tela de entrada (banco ausente/estragado): recusam se o banco já estiver aberto
    listarBackupsSemBanco: async () => backup.listarSemBanco(),
    restaurarSemBanco: async (id, segredo) => {
      const r = await backup.restaurarSemBanco(id, segredo)
      if (r.ok) {
        // não exercitado nos testes (sem Electron)
        app.relaunch()
        app.exit(0)
      }
      return r
    }
  }
  for (const canal of CANAIS) {
    ipcMain.handle(`api:${canal}`, (_evento, ...args: unknown[]) =>
      (api[canal] as (...a: unknown[]) => unknown)(...args)
    )
  }
  return { acesso, backup }
}
