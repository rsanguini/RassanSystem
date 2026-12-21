// Máscaras e validações de campos de cadastro (pt-BR). Funções puras, usadas pela tela e pelo processo principal.
import type { TipoCliente } from './tipos'

export const soDigitos = (s: string) => s.replace(/\D/g, '')

/** Contato provisório do importador: as pastas antigas não têm telefone nem e-mail. Conta como "sem contato". */
export const CONTATO_PROVISORIO = 'Não informado'

/** Cliente sem telefone e sem e-mail de verdade (vazio ou só o contato provisório da importação): ganha o selo "sem contato". */
export function semContato(telefone?: string | null, email?: string | null): boolean {
  const tel = (telefone ?? '').trim()
  return (!tel || tel === CONTATO_PROVISORIO) && !(email ?? '').trim()
}

// ---- Telefone ----
export const MSG_TELEFONE = 'Telefone incompleto. Use DDD + número, ex.: (11) 91234-5678'

/** Dígitos nacionais (DDD + número), sem +55 nem o 0 de operadora, no máximo 11. */
function digitosTelefone(s: string): string {
  let d = soDigitos(s)
  if (s.trim().startsWith('+')) {
    if (d.startsWith('55')) d = d.slice(2)
    else if (d === '5') d = ''
  } else if (d.length > 11 && d.startsWith('55')) d = d.slice(2)
  if (d.length > 11 && d.startsWith('0')) d = d.slice(1)
  return d.slice(0, 11)
}

/** `+55 (11) 91234-5678` ou `+55 (11) 1234-5678`; aceita colar com ou sem +55, espaços e traços. */
export function mascaraTelefone(s: string): string {
  const d = digitosTelefone(s)
  if (!d) return ''
  const ddd = d.slice(0, 2)
  if (d.length <= 2) return `+55 (${ddd}`
  const n = d.slice(2)
  const corte = n.startsWith('9') ? 5 : 4
  return `+55 (${ddd}) ${n.length > corte ? `${n.slice(0, corte)}-${n.slice(corte)}` : n}`
}

/** DDD 11–99 mais 9 dígitos começando em 9 (celular) ou 8 dígitos que não começam em 9 (fixo). */
export function telefoneValido(s: string): boolean {
  const d = digitosTelefone(s)
  const ddd = Number(d.slice(0, 2))
  if (d.length < 10 || !(ddd >= 11 && ddd <= 99)) return false
  const n = d.slice(2)
  return n.length === 9 ? n.startsWith('9') : !n.startsWith('9')
}

export const erroTelefone = (s: string) => (!s.trim() || telefoneValido(s) ? '' : MSG_TELEFONE)

/** Para mostrar: formata o que for válido; o resto (legado, "Não informado") aparece como está. */
export function exibirTelefone(s: string | null | undefined): string {
  if (!s) return ''
  return telefoneValido(s) ? mascaraTelefone(s) : s
}

// ---- CPF / CNPJ ----
function digitoVerificador(base: number[], pesos: number[]): number {
  const soma = base.reduce((t, n, i) => t + n * pesos[i], 0)
  const r = soma % 11
  return r < 2 ? 0 : 11 - r
}

function verificar(d: string, tamanho: number, pesos1: number[], pesos2: number[]): boolean {
  if (d.length !== tamanho || /^(\d)\1+$/.test(d)) return false
  const n = d.split('').map(Number)
  const corpo = tamanho - 2
  const d1 = digitoVerificador(n.slice(0, corpo), pesos1)
  const d2 = digitoVerificador([...n.slice(0, corpo), d1], pesos2)
  return n[corpo] === d1 && n[corpo + 1] === d2
}

const P_CPF1 = [10, 9, 8, 7, 6, 5, 4, 3, 2]
const P_CPF2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]
const P_CNPJ1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
const P_CNPJ2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

export const mascaraCpf = (s: string) =>
  soDigitos(s).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, '$1-$2')

export const mascaraCnpj = (s: string) =>
  soDigitos(s).slice(0, 14).replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2}\.\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{2}\.\d{3}\.\d{3})(\d)/, '$1/$2').replace(/^(\d{2}\.\d{3}\.\d{3}\/\d{4})(\d)/, '$1-$2')

export const cpfValido = (s: string) => verificar(soDigitos(s), 11, P_CPF1, P_CPF2)
export const cnpjValido = (s: string) => verificar(soDigitos(s), 14, P_CNPJ1, P_CNPJ2)

const ehCnpj = (s: string, tipo?: TipoCliente) => (tipo ? tipo === 'empresa' : soDigitos(s).length > 11)

/** Pelo tipo do cliente (pessoa = CPF, empresa = CNPJ); sem tipo, pela quantidade de dígitos. */
export const mascaraDocumento = (s: string, tipo?: TipoCliente) => (ehCnpj(s, tipo) ? mascaraCnpj(s) : mascaraCpf(s))

export function erroDocumento(s: string, tipo?: TipoCliente): string {
  const d = soDigitos(s)
  if (!s.trim()) return ''
  const cnpj = ehCnpj(s, tipo)
  const nome = cnpj ? 'CNPJ' : 'CPF'
  if (d.length < (cnpj ? 14 : 11)) return `${nome} incompleto`
  return (cnpj ? cnpjValido(s) : cpfValido(s)) ? '' : `${nome} inválido`
}

/** Para mostrar: 11 ou 14 dígitos viram CPF ou CNPJ formatado; o resto aparece como está. */
export function exibirDocumento(s: string | null | undefined): string {
  if (!s) return ''
  if (/[^\d.\-/\s]/.test(s)) return s
  const n = soDigitos(s).length
  return n === 11 ? mascaraCpf(s) : n === 14 ? mascaraCnpj(s) : s
}

/** Para listas rápidas: esconde o começo e o fim. CPF vira ***.456.789-**; CNPJ vira **.345.678/****-**; o resto mostra só o final. */
export function documentoParcial(s: string | null | undefined): string {
  const d = soDigitos(s ?? '')
  if (!d) return ''
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/****-**`
  return d.length > 4 ? `***${d.slice(-2)}` : '***'
}

// ---- CEP ----
export const mascaraCep = (s: string) => soDigitos(s).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2')
export const cepValido = (s: string) => soDigitos(s).length === 8
export const erroCep = (s: string) => (!s.trim() || cepValido(s) ? '' : 'CEP incompleto')

// ---- E-mail ----
export const emailValido = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim())
export const erroEmail = (s: string) => (!s.trim() || emailValido(s) ? '' : 'E-mail inválido. Ex.: nome@empresa.com.br')

// ---- Placa ----
/** Maiúsculas, sem hífen nem espaço, até 7 caracteres (forma guardada). */
const limpaPlaca = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
export const normalizarPlaca = (s: string) => limpaPlaca(s).slice(0, 7)
export const mascaraPlaca = (s: string) => normalizarPlaca(s).replace(/^(.{3})(.)/, '$1-$2')
/** Antiga (ABC-1234) ou Mercosul (ABC-1D23). */
export const placaValida = (s: string) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(limpaPlaca(s))
export const erroPlaca = (s: string) => (!s.trim() || placaValida(s) ? '' : 'Placa inválida. Use ABC-1D23 ou ABC-1234')
export const exibirPlaca = (s: string | null | undefined) => (!s ? '' : placaValida(s) ? mascaraPlaca(s) : s)

// ---- Prêmio (R$) ----
/**
 * Prêmio em formato brasileiro: "1.234,56", "1500,5", "1.500" (milhar) ou "1234.56" (ponto decimal, até 2 casas).
 * Vazio → undefined. Qualquer outra coisa (formato americano "1,234.56", "0x10", "1e3", sinal, 3 casas) → NaN.
 */
export function lerPremio(s: string): number | undefined {
  const t = s.trim().replace(/^R\$\s*/, '')
  if (!t) return undefined
  let inteiro = t
  let decimais = ''
  if (t.includes(',')) {
    const partes = t.split(',')
    if (partes.length !== 2) return NaN
    ;[inteiro, decimais] = partes
  } else if (/^\d+\.\d{1,2}$/.test(t)) {
    ;[inteiro, decimais] = t.split('.')
  }
  // parte inteira: só dígitos, ou milhares com ponto a cada 3 dígitos ("12.500")
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(inteiro)) return NaN
  const normal = inteiro.replace(/\./g, '') + (decimais ? `.${decimais}` : '')
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return NaN
  return Number(normal)
}

export const formatarPremio = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// ---- Data digitada (dd/mm/aaaa) ----
export const mascaraData = (s: string) =>
  soDigitos(s).slice(0, 8).replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2')

/** dd/mm/aaaa → AAAA-MM-DD, ou null se não for uma data real do calendário (29/02 só em ano bissexto). */
export function dataBRParaISO(s: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim())
  if (!m) return null
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(a, mes - 1, d))
  const ok = dt.getUTCFullYear() === a && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d
  return ok ? `${m[3]}-${m[2]}-${m[1]}` : null
}
