/** Cores do selo de vencimento (mesmas da lista de Clientes). */
export const COR_FAIXA = {
  vencido: { fundo: '#FBE4E1', texto: '#A4261C' },
  ate30: { fundo: '#FCEFD3', texto: '#7A4B00' },
  de31a60: { fundo: '#F1EBE3', texto: '#5B4A36' },
  em_dia: { fundo: '#EAF1F8', texto: '#004182' }
} as const

export { textoDias } from '@/shared/dominio'
