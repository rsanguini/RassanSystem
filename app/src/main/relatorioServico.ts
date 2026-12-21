import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import type { Db } from './banco'
import { montarRelatorioMensal } from './relatorio'
import { cabecalhoPdf, montarHtmlRelatorio, rodapePdf, type RecursosRelatorio } from './relatorioHtml'
import { exigirHoje } from './guardas'
import type { ItemRelatorioGerado, RelatorioMensal, ResultadoGerarRelatorio } from '@/shared/relatorio'

export interface PedidoImpressao {
  html: string
  /** modelos de cabeçalho (repetido) e rodapé (página X de Y) da impressão do Electron */
  cabecalho: string
  rodape: string
  /** pasta Relatórios: lá o impressor pode guardar o rascunho HTML, que apaga ao terminar */
  pasta: string
}

export interface OpcoesServicoRelatorios {
  db: () => Db
  /** pasta Relatórios (nunca vem do renderer) */
  raiz: string
  /** lança "Entre no programa primeiro." se ainda não entrou */
  exigirAberto: () => void
  /** AAAA-MM-DDTHH:MM local (hora de gerar; vai no nome do arquivo) */
  agora: () => string
  /** HTML → PDF (Electron: janela escondida + printToPDF; nos testes, um dublê) */
  imprimir: (p: PedidoImpressao) => Promise<Buffer>
  /** shell.openPath: abre arquivo ou pasta */
  abrir: (caminho: string) => Promise<void>
  recursos?: RecursosRelatorio
}

const NOME = /^Relatorio_(\d{4}-\d{2})_(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(?:-(\d+))?\.pdf$/
const AGORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

/**
 * Relatórios mensais em PDF. O renderer só manda mês, "hoje" e (para abrir) o nome de um relatório que a própria lista devolveu;
 * o caminho é sempre montado aqui. Todos os métodos recusam antes de entrar.
 */
export function criarServicoRelatorios(o: OpcoesServicoRelatorios) {
  function nomes(): ItemRelatorioGerado[] {
    let arquivos: string[]
    try { arquivos = readdirSync(o.raiz) } catch { return [] }
    return arquivos
      .map((nome) => ({ nome, m: NOME.exec(nome) }))
      .filter((x): x is { nome: string; m: RegExpExecArray } => x.m !== null)
      .map(({ nome, m }) => ({ nome, mes: m[1], geradoEm: `${m[2]}T${m[3]}:${m[4]}` }))
      .sort((a, b) => b.geradoEm.localeCompare(a.geradoEm) || b.nome.localeCompare(a.nome))
  }

  /** Cria o arquivo só se o nome estiver livre (flag 'wx'); senão tenta -2, -3… Nunca sobrescreve. */
  async function gravarSemSobrescrever(base: string, pdf: Buffer): Promise<string> {
    mkdirSync(o.raiz, { recursive: true })
    for (let n = 1; n < 1000; n++) {
      const nome = `${base}${n === 1 ? '' : `-${n}`}.pdf`
      let f
      try { f = await open(join(o.raiz, nome), 'wx') } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
        throw e
      }
      try {
        await f.writeFile(pdf)
        await f.sync()
      } catch (e) {
        await f.close()
        rmSync(join(o.raiz, nome), { force: true })
        throw e
      }
      await f.close()
      return nome
    }
    throw new Error('Não foi possível gerar o PDF.')
  }

  return {
    previa: async (mes: unknown, hoje: unknown): Promise<RelatorioMensal> => {
      o.exigirAberto()
      return montarRelatorioMensal(o.db(), mes as string, exigirHoje(hoje))
    },
    gerarPdf: async (mes: unknown, hoje: unknown): Promise<ResultadoGerarRelatorio> => {
      o.exigirAberto()
      const dia = exigirHoje(hoje)
      const relatorio = montarRelatorioMensal(o.db(), mes as string, dia) // valida o mês
      const geradoEm = o.agora()
      if (!AGORA.test(geradoEm)) throw new Error('Hora inválida.')
      const html = montarHtmlRelatorio(relatorio, { geradoEm, recursos: o.recursos })
      let pdf: Buffer
      try {
        pdf = await o.imprimir({ html, cabecalho: cabecalhoPdf(relatorio), rodape: rodapePdf(), pasta: o.raiz })
      } catch {
        throw new Error('Não foi possível gerar o PDF. Tente de novo.')
      }
      if (!Buffer.isBuffer(pdf) || pdf.subarray(0, 4).toString('latin1') !== '%PDF') throw new Error('Não foi possível gerar o PDF. Tente de novo.')
      const nome = await gravarSemSobrescrever(`Relatorio_${relatorio.mes}_${geradoEm.slice(0, 10)}-${geradoEm.slice(11, 13)}${geradoEm.slice(14, 16)}`, pdf)
      return { nome, mes: relatorio.mes, parcial: relatorio.periodo.parcial }
    },
    listar: async (): Promise<ItemRelatorioGerado[]> => {
      o.exigirAberto()
      return nomes()
    },
    /** `nome` tem de ser exatamente um dos nomes da lista (nada de caminhos): é o que impede de abrir outro arquivo. */
    abrir: async (nome: unknown): Promise<void> => {
      o.exigirAberto()
      const achado = typeof nome === 'string' ? nomes().find((n) => n.nome === nome) : undefined
      if (!achado) throw new Error('Relatório não encontrado.')
      try { await o.abrir(join(o.raiz, achado.nome)) } catch {
        throw new Error('Não foi possível abrir. Confira se o arquivo ainda está na pasta.')
      }
    },
    abrirPasta: async (): Promise<void> => {
      o.exigirAberto()
      mkdirSync(o.raiz, { recursive: true })
      try { await o.abrir(o.raiz) } catch {
        throw new Error('Não foi possível abrir a pasta.')
      }
    }
  }
}
export type ServicoRelatorios = ReturnType<typeof criarServicoRelatorios>
