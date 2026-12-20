/** "Hoje" no fuso do computador, como AAAA-MM-DD. Nunca usar toISOString(), que converte para UTC. */
export function hojeISO(agora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`
}

/** AAAA-MM-DD → dd/mm/aaaa (só troca a ordem das partes; sem Date). */
export function dataBR(iso: string): string {
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

/** true se for uma data ISO AAAA-MM-DD que existe no calendário (rejeita 2027-02-30). */
export function dataISOValida(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [a, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Data e hora locais como AAAA-MM-DDTHH:MM (para carimbos de backup). Nunca toISOString(), que converte para UTC. */
export function agoraLocal(agora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${hojeISO(agora)}T${p(agora.getHours())}:${p(agora.getMinutes())}`
}
