import { diasParaVencer } from '@/shared/dominio'

/** Cores do selo de vencimento (mesmas da lista de Clientes). */
export const COR_FAIXA = {
  vencido: { fundo: '#FBE4E1', texto: '#A4261C' },
  ate30: { fundo: '#FCEFD3', texto: '#7A4B00' },
  de31a60: { fundo: '#F1EBE3', texto: '#5B4A36' },
  em_dia: { fundo: '#EAF1F8', texto: '#004182' }
} as const

export function textoDias(fim: string, hoje: string): string {
  const d = diasParaVencer(fim, hoje)
  if (d < 0) return `vencido há ${-d} ${-d === 1 ? 'dia' : 'dias'}`
  if (d === 0) return 'vence hoje'
  return `em ${d} ${d === 1 ? 'dia' : 'dias'}`
}
