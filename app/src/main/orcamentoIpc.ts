import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import type { Db } from './banco'
import { exigirHoje } from './guardas'
import { criarOrcamentoRapido, sugerirClientes } from './orcamentoRapido'
import type { NovoOrcamentoRapido, PdfEscolhido, ResultadoOrcamentoRapido, ResultadoSugestoes } from '@/shared/tipos'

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
    }
  }
}

export type ServicoOrcamento = ReturnType<typeof criarServicoOrcamento>
