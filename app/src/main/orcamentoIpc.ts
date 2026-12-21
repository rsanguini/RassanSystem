import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import type { Db } from './banco'
import { exigirHoje } from './guardas'
import { criarOrcamentoRapido, sugerirClientes } from './orcamentoRapido'
import {
  concluirCotacao, concluirRenovacao, confirmarCancelamento, desistirCancelamento, listarPedidosCancelamento, registrarCancelamento,
  registrarCotacao, registrarRenovacao, registrarSinistro
} from './registro'
import { limparFiltro } from './guardas'
import type {
  ConclusaoRenovacao, DadosContratoFechado, FiltroCancelados, ItemPedidoCancelamento, NovoOrcamentoRapido, PdfEscolhido,
  RegistroCancelamento, RegistroCotacao, RegistroRenovacao, RegistroSinistro, ResultadoOrcamentoRapido, ResultadoRegistro,
  ResultadoSugestoes
} from '@/shared/tipos'

const MAX_CODIGOS = 500

export interface OpcoesServicoOrcamento {
  db: () => Db
  raizClientes: string
  /** lança "Entre no programa primeiro." se ainda não entrou */
  exigirAberto: () => void
  /** caixa de diálogo do sistema (vários PDFs); devolve caminhos ou [] se cancelou */
  escolherArquivos: () => Promise<string[]>
}

/**
 * Canais do orçamento rápido. O renderer nunca vê nem manda caminhos: a caixa de diálogo do main devolve nome + código
 * de uso único, e só os códigos emitidos aqui valem no salvamento. Código só é gasto quando a cotação é gravada.
 */
export function criarServicoOrcamento(o: OpcoesServicoOrcamento) {
  const codigos = new Map<string, string>()

  /** Códigos (opcionais) → caminhos. Lista que não é de textos vira vazia; código desconhecido recusa tudo. */
  function caminhosDe(pdfs: unknown): { fichas: string[]; caminhos: string[] } {
    const fichas = Array.isArray(pdfs) ? pdfs.filter((t): t is string => typeof t === 'string' && t !== '') : []
    const caminhos = fichas.map((t) => codigos.get(t))
    if (caminhos.some((c) => c === undefined)) throw new Error('Escolha os PDFs de novo.')
    return { fichas, caminhos: caminhos as string[] }
  }
  /** Registro com PDFs: troca códigos por caminhos e só gasta os códigos se o registro foi gravado. */
  async function comPdfs<T extends object>(d: T, hoje: unknown, gravar: (d: T & { pdfs: string[] }, dia: string) => Promise<ResultadoRegistro>) {
    o.exigirAberto()
    const dia = exigirHoje(hoje)
    const { fichas, caminhos } = caminhosDe(d && typeof d === 'object' ? (d as { pdfs?: unknown }).pdfs : undefined)
    const r = await gravar({ ...d, pdfs: caminhos }, dia)
    for (const t of fichas) codigos.delete(t)
    return r
  }

  return {
    escolherPdfs: async (): Promise<PdfEscolhido[]> => {
      o.exigirAberto() // antes de entrar, nem abre a caixa de diálogo
      const caminhos = [...new Set(await o.escolherArquivos())]
      while (codigos.size + caminhos.length > MAX_CODIGOS && codigos.size > 0) {
        codigos.delete(codigos.keys().next().value as string) // esquece os mais antigos
      }
      return caminhos.map((c) => {
        const token = randomUUID()
        codigos.set(token, c)
        return { token, nome: basename(c) }
      })
    },

    sugerirClientes: async (texto: string): Promise<ResultadoSugestoes> => {
      o.exigirAberto()
      return sugerirClientes(o.db(), texto)
    },

    criarOrcamentoRapido: async (d: NovoOrcamentoRapido, hoje: string): Promise<ResultadoOrcamentoRapido> => {
      o.exigirAberto()
      const dia = exigirHoje(hoje)
      const fichas = d && Array.isArray(d.pdfs) ? d.pdfs.filter((t): t is string => typeof t === 'string' && t !== '') : []
      if (fichas.length === 0) throw new Error('Anexe pelo menos um PDF.')
      const caminhos = fichas.map((t) => codigos.get(t))
      if (caminhos.some((c) => c === undefined)) throw new Error('Escolha os PDFs de novo.')
      const r = await criarOrcamentoRapido(o.db(), o.raizClientes, { ...d, pdfs: caminhos as string[] }, dia)
      for (const t of fichas) codigos.delete(t) // cotação gravada: códigos gastos (uso único)
      return r
    },

    // ---- Registro rápido (já feito ou em aberto). Todos recusam antes de entrar e conferem o "hoje" do renderer. ----
    registrarCotacao: (d: RegistroCotacao, hoje: string): Promise<ResultadoRegistro> =>
      comPdfs(d, hoje, (x, dia) => registrarCotacao(o.db(), o.raizClientes, x, dia)),

    concluirCotacao: (id: number, d: { contrato: DadosContratoFechado; pdfs?: string[] }, hoje: string): Promise<ResultadoRegistro> =>
      comPdfs(d, hoje, (x, dia) => concluirCotacao(o.db(), o.raizClientes, id, x, dia)),

    registrarRenovacao: (d: RegistroRenovacao, hoje: string): Promise<ResultadoRegistro> =>
      comPdfs(d, hoje, (x, dia) => registrarRenovacao(o.db(), o.raizClientes, x as RegistroRenovacao, dia)),

    concluirRenovacao: (contratoId: number, d: ConclusaoRenovacao, hoje: string): Promise<ResultadoRegistro> =>
      comPdfs(d, hoje, (x, dia) => concluirRenovacao(o.db(), o.raizClientes, contratoId, x as ConclusaoRenovacao, dia)),

    registrarSinistro: (d: RegistroSinistro, hoje: string): Promise<ResultadoRegistro> =>
      comPdfs(d, hoje, (x, dia) => registrarSinistro(o.db(), o.raizClientes, x, dia)),

    registrarCancelamento: async (d: RegistroCancelamento, hoje: string): Promise<ResultadoRegistro> => {
      o.exigirAberto()
      return registrarCancelamento(o.db(), d, exigirHoje(hoje))
    },

    confirmarCancelamento: async (contratoId: number, data: string, motivo: string | undefined, hoje: string): Promise<void> => {
      o.exigirAberto()
      confirmarCancelamento(o.db(), contratoId, data, motivo, exigirHoje(hoje))
    },

    desistirCancelamento: async (contratoId: number, hoje: string): Promise<void> => {
      o.exigirAberto()
      desistirCancelamento(o.db(), contratoId, exigirHoje(hoje))
    },

    listarPedidosCancelamento: async (filtro?: FiltroCancelados): Promise<ItemPedidoCancelamento[]> => {
      o.exigirAberto()
      return listarPedidosCancelamento(o.db(), limparFiltro(filtro))
    }
  }
}

export type ServicoOrcamento = ReturnType<typeof criarServicoOrcamento>
