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
