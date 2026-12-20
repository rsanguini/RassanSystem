import { dataISOValida } from './data'

/**
 * Regras puras de backup: nomes dos arquivos, carimbos e quais cópias manter.
 * Carimbo = AAAA-MM-DD-HHMM (hora local de quando o backup foi feito).
 */

const RE_CARIMBO = /^(\d{4}-\d{2}-\d{2})-([01]\d|2[0-3])([0-5]\d)$/
const RE_AGORA = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/
const RE_BANCO = /^rassan-(\d{4}-\d{2}-\d{2}-\d{4})\.db$/
const RE_CHAVES = /^chaves-(\d{4}-\d{2}-\d{2}-\d{4})\.json$/
const RE_ID = /^(local|externo|antes):(.+)$/

export type OrigemBackup = 'local' | 'externo' | 'antes'

export function carimboValido(s: unknown): s is string {
  if (typeof s !== 'string') return false
  const m = RE_CARIMBO.exec(s)
  return !!m && dataISOValida(m[1])
}

/** `agora` = AAAA-MM-DDTHH:MM (hora local) → AAAA-MM-DD-HHMM. */
export function carimbo(agora: string): string {
  const m = RE_AGORA.exec(agora)
  if (!m || !dataISOValida(m[1])) throw new Error('Data e hora inválidas para o backup.')
  return `${m[1]}-${m[2]}${m[3]}`
}

/** AAAA-MM-DD-HHMM → AAAA-MM-DDTHH:MM */
export function carimboParaAgora(c: string): string {
  return `${c.slice(0, 10)}T${c.slice(11, 13)}:${c.slice(13, 15)}`
}

export const nomeArquivoBanco = (c: string) => `rassan-${c}.db`
export const nomeArquivoChaves = (c: string) => `chaves-${c}.json`
export const PREFIXO_ANTES = 'antes-da-restauracao-'

export function lerCarimboBanco(nome: string): string | null {
  const m = RE_BANCO.exec(nome)
  return m && carimboValido(m[1]) ? m[1] : null
}

export function lerCarimboChaves(nome: string): string | null {
  const m = RE_CHAVES.exec(nome)
  return m && carimboValido(m[1]) ? m[1] : null
}

export function lerCarimboAntes(nome: string): string | null {
  if (!nome.startsWith(PREFIXO_ANTES)) return null
  const c = nome.slice(PREFIXO_ANTES.length)
  return carimboValido(c) ? c : null
}

/** Id que o renderer manda para restaurar: "local:AAAA-MM-DD-HHMM" (nunca um caminho). */
export function idBackupValido(id: unknown): { origem: OrigemBackup; carimbo: string } | null {
  if (typeof id !== 'string') return null
  const m = RE_ID.exec(id)
  if (!m || !carimboValido(m[2])) return null
  return { origem: m[1] as OrigemBackup, carimbo: m[2] }
}

// ---- datas sem fuso (UTC só como calculadora de calendário) ----

function diaNumero(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number)
  return Math.round(Date.UTC(a, m - 1, d) / 86_400_000)
}

function deNumero(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10)
}

/** Dias corridos de `de` até `ate` (AAAA-MM-DD). */
export function diasEntre(de: string, ate: string): number {
  return diaNumero(ate) - diaNumero(de)
}

/** Mesmo dia `n` meses antes; se o dia não existir, o último dia daquele mês (31/12 − 2 = 31/10; 30/04 − 2 = 28/02). */
function mesesAntes(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  const total = a * 12 + (m - 1) - n
  const ano = Math.floor(total / 12)
  const mes = (total % 12) + 1
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  const p = (x: number) => String(x).padStart(2, '0')
  return `${ano}-${p(mes)}-${p(Math.min(d, ultimo))}`
}

/** Semana de segunda a domingo (1970-01-05 foi segunda-feira = dia 4). */
const semana = (iso: string) => Math.floor((diaNumero(iso) - 4) / 7)

/**
 * Quais cópias manter (devolve os `arquivo`):
 * - todas dos últimos 7 dias (hoje e os 6 dias anteriores; datas no futuro também);
 * - da faixa até 2 meses atrás: a mais antiga de cada semana (segunda a domingo);
 * - antes disso: a mais antiga de cada mês;
 * - sempre a mais recente que não está no futuro; data futura ou ilegível nunca é descartada.
 * Escolher a mais antiga de cada grupo é estável: a cópia guardada não muda de um dia para o outro.
 */
export function selecionarParaManter(copias: { arquivo: string; criadaEm: string }[], hoje: string): string[] {
  const manter = new Set<string>()
  const validas = copias.filter((c) => {
    const ok = typeof c.criadaEm === 'string' && dataISOValida(c.criadaEm.slice(0, 10))
    if (!ok) manter.add(c.arquivo)
    return ok
  })
  if (validas.length === 0) return copias.filter((c) => manter.has(c.arquivo)).map((c) => c.arquivo)
  const ordem = [...validas].sort((a, b) =>
    a.criadaEm < b.criadaEm ? -1 : a.criadaEm > b.criadaEm ? 1 : a.arquivo < b.arquivo ? -1 : a.arquivo > b.arquivo ? 1 : 0
  )
  // "a mais recente" é a mais nova que não está no futuro (relógio errado); as futuras ficam de qualquer jeito
  const naoFuturas = ordem.filter((c) => c.criadaEm.slice(0, 10) <= hoje)
  manter.add((naoFuturas.length ? naoFuturas : ordem)[(naoFuturas.length ? naoFuturas : ordem).length - 1].arquivo)
  const limite7 = deNumero(diaNumero(hoje) - 6)
  const limite2m = mesesAntes(hoje, 2)
  const grupos = new Set<string>()
  for (const c of ordem) {
    const d = c.criadaEm.slice(0, 10)
    let grupo: string
    if (d >= limite7) {
      manter.add(c.arquivo)
      continue
    } else if (d >= limite2m) {
      grupo = `s${semana(d)}`
    } else {
      grupo = `m${d.slice(0, 7)}`
    }
    if (!grupos.has(grupo)) {
      grupos.add(grupo)
      manter.add(c.arquivo)
    }
  }
  return copias.filter((c) => manter.has(c.arquivo)).map((c) => c.arquivo)
}
