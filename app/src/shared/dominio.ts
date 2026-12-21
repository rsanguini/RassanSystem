// Regras puras do domínio. Datas são strings ISO AAAA-MM-DD; "hoje" é sempre parâmetro.
import type {
  ItemRenovacao, Produto, SituacaoRenovacao, TipoDocumento
} from './tipos'
import { TIPOS_DOCUMENTO } from './tipos'

const MS_DIA = 86_400_000

function utc(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number)
  return Date.UTC(a, m - 1, d)
}

/** Dias até o fim da vigência; 0 = vence hoje; negativo = vencido. */
export function diasParaVencer(fim: string, hoje: string): number {
  return Math.round((utc(fim) - utc(hoje)) / MS_DIA)
}

const ehBissexto = (ano: number) => (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0

/** Mesma data um ano depois, só com texto; 29/02 vira 28/02 quando o ano seguinte não é bissexto. */
export function somarUmAno(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  const ano = a + 1
  const dia = m === 2 && d === 29 && !ehBissexto(ano) ? 28 : d
  const p = (n: number, t = 2) => String(n).padStart(t, '0')
  return `${p(ano, 4)}-${p(m)}-${p(dia)}`
}

/**
 * Próxima vez em que o dia/mês de `base` cai (hoje conta). 29/02 vira 28/02 nos anos que não são bissextos.
 * Nunca antes de `base`. Serve para o aniversário (reajuste) do plano de saúde.
 */
export function proximoAniversario(base: string, hoje: string): string {
  const [, m, d] = base.split('-').map(Number)
  const p = (n: number, t = 2) => String(n).padStart(t, '0')
  const em = (ano: number) => `${p(ano, 4)}-${p(m)}-${p(m === 2 && d === 29 && !ehBissexto(ano) ? 28 : d)}`
  const ano = Number(hoje.slice(0, 4))
  let c = em(ano)
  if (c < hoje) c = em(ano + 1)
  return c < base ? base : c
}

/** Dias até o primeiro retorno ao cliente numa cotação nova, quando a data não é informada. */
export const DIAS_RETORNO_PADRAO = 3

/** Soma (ou subtrai, se negativo) dias a uma data ISO, sem fuso: cruza mês, ano e fevereiro bissexto. */
export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(a, m - 1, d + dias))
  const p = (n: number, tam = 2) => String(n).padStart(tam, '0')
  return `${p(t.getUTCFullYear(), 4)}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`
}

export type FaixaVencimento = 'vencido' | 'ate30' | 'de31a60' | 'em_dia'

export function faixaVencimento(dias: number): FaixaVencimento {
  if (dias < 0) return 'vencido'
  if (dias <= 30) return 'ate30'
  if (dias <= 60) return 'de31a60'
  return 'em_dia'
}

const ORDEM_URGENCIA: Record<SituacaoRenovacao, number> = {
  sem_contato: 0, aguardando_cliente: 1, em_negociacao: 2, renovado: 3, nao_renovou: 4
}

const chaveNome = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const porNome = (a: ItemRenovacao, b: ItemRenovacao) =>
  chaveNome(a.clienteNome).localeCompare(chaveNome(b.clienteNome), 'pt-BR')
const porFim = (a: ItemRenovacao, b: ItemRenovacao) => (a.fim < b.fim ? -1 : a.fim > b.fim ? 1 : 0)

export function ordenarRenovacoes(
  itens: ItemRenovacao[],
  modo: 'urgencia' | 'vencimento' | 'nome',
  _hoje: string
): ItemRenovacao[] {
  const cmp = (a: ItemRenovacao, b: ItemRenovacao): number => {
    if (modo === 'urgencia') {
      const u = ORDEM_URGENCIA[a.situacao] - ORDEM_URGENCIA[b.situacao]
      return u || porFim(a, b) || porNome(a, b)
    }
    if (modo === 'vencimento') return porFim(a, b) || porNome(a, b)
    return porNome(a, b) || porFim(a, b)
  }
  return [...itens].sort((a, b) => cmp(a, b) || a.contratoId - b.contratoId)
}

export function filtrarRenovacoes(
  itens: ItemRenovacao[],
  f: { situacao?: SituacaoRenovacao | 'sem_resposta'; produto?: Produto }
): ItemRenovacao[] {
  const situacaoOk = (i: ItemRenovacao) =>
    !f.situacao ||
    (f.situacao === 'sem_resposta' ? i.situacao === 'sem_contato' || i.situacao === 'aguardando_cliente' : i.situacao === f.situacao)
  return itens.filter(i => situacaoOk(i) && (!f.produto || i.produto === f.produto))
}

/** "vencido há 3 dias", "vence hoje", "em 12 dias". */
export function textoDias(fim: string, hoje: string): string {
  const d = diasParaVencer(fim, hoje)
  if (d < 0) return `vencido há ${-d} ${-d === 1 ? 'dia' : 'dias'}`
  if (d === 0) return 'vence hoje'
  return `em ${d} ${d === 1 ? 'dia' : 'dias'}`
}

export function separarConcluidos(itens: ItemRenovacao[]): {
  ativos: ItemRenovacao[]
  concluidos: ItemRenovacao[]
} {
  const concluido = (i: ItemRenovacao) => i.situacao === 'renovado' || i.situacao === 'nao_renovou'
  return { ativos: itens.filter(i => !concluido(i)), concluidos: itens.filter(concluido) }
}

const RESERVADO = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** Nome de pasta válido no Windows, mantendo acentos. */
export function nomePastaSegura(nome: string): string {
  let s = nome
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
  const limpar = (t: string) => t.replace(/^\s+/, '').replace(/[. ]+$/, '')
  s = limpar(s)
  s = limpar(Array.from(s).slice(0, 80).join(''))
  if (!s) return 'Sem nome'
  // Windows trata "CON", "CON.txt" e "CON .x" como dispositivo
  const base = s.split('.')[0].trimEnd()
  if (RESERVADO.test(base)) s = base + '_' + s.slice(base.length)
  return s
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Ex.: 2026-01-09_Apolice_PortoSeguro.pdf */
export function nomeArquivoPdf(data: string, tipo: TipoDocumento, seguradora: string): string {
  const t = semAcento(TIPOS_DOCUMENTO[tipo]).replace(/[^A-Za-z0-9]/g, '')
  const s = semAcento(seguradora).replace(/[^A-Za-z0-9]/g, '') || 'SemSeguradora'
  return `${data}_${t}_${s}.pdf`
}

/** Acrescenta " (2)", " (3)"... antes da extensão; compara sem diferenciar caixa. */
export function nomeUnico(nome: string, existentes: string[]): string {
  const usados = new Set(existentes.map(e => e.toLowerCase()))
  if (!usados.has(nome.toLowerCase())) return nome
  const ponto = nome.lastIndexOf('.')
  const base = ponto > 0 ? nome.slice(0, ponto) : nome
  const ext = ponto > 0 ? nome.slice(ponto) : ''
  for (let n = 2; ; n++) {
    const candidato = `${base} (${n})${ext}`
    if (!usados.has(candidato.toLowerCase())) return candidato
  }
}

/** Chave para comparar nomes de clientes: sem acento, sem caixa, sem espaços nas pontas nem repetidos. */
export function nomeNormalizado(nome: string): string {
  return nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Busca por texto: sem acento, sem caixa, espaços repetidos contam como um. Consulta vazia casa tudo. */
export function contemTexto(campo: string | null | undefined, consulta: string): boolean {
  const q = nomeNormalizado(consulta)
  if (!q) return true
  return campo ? nomeNormalizado(campo).includes(q) : false
}
