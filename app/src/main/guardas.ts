import { dataISOValida } from '@/shared/data'

/** `hoje` vem do renderer: se não for uma data ISO real, falha em voz alta em vez de devolver lista vazia. */
export function exigirHoje(hoje: unknown): string {
  if (!dataISOValida(hoje)) throw new Error('Data de hoje inválida.')
  return hoje
}
