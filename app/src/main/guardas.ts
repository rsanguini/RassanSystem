import { dataISOValida } from '@/shared/data'

/** `hoje` vem do renderer: se não for uma data ISO real, falha em voz alta em vez de devolver lista vazia. */
export function exigirHoje(hoje: unknown): string {
  if (!dataISOValida(hoje)) throw new Error('Data de hoje inválida.')
  return hoje
}

/**
 * Filtros vêm do renderer: só texto e verdadeiro/falso passam (o resto some); texto com mais de 200 caracteres é cortado.
 * Quem não manda objeto recebe filtro vazio.
 */
export function limparFiltro<T extends object>(f: unknown): T {
  const saida: Record<string, string | boolean> = {}
  if (f && typeof f === 'object' && !Array.isArray(f)) {
    for (const [k, v] of Object.entries(f)) {
      if (typeof v === 'string') saida[k] = v.slice(0, 200)
      else if (typeof v === 'boolean') saida[k] = v
    }
  }
  return saida as T
}
