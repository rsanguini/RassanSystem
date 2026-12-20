import { useEffect, useState } from 'react'
import { hojeISO } from '@/shared/data'

/** Milissegundos até a próxima meia-noite do relógio local (nunca UTC). */
function msAteMeiaNoite(agora: Date): number {
  const proxima = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1)
  return Math.max(1000, proxima.getTime() - agora.getTime())
}

/**
 * "Hoje" local como AAAA-MM-DD. Troca sozinho na virada da meia-noite com o programa aberto e
 * é conferido de novo quando a janela volta a ter foco (o computador pode ter dormido).
 */
export function useHoje(): string {
  const [hoje, setHoje] = useState(() => hojeISO())

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const conferir = () => {
      setHoje(hojeISO())
      clearTimeout(timer)
      timer = setTimeout(conferir, msAteMeiaNoite(new Date()) + 50)
    }
    // confere já na montagem: a data pode ter virado entre o primeiro render e o efeito
    conferir()
    const aoVisivel = () => { if (document.visibilityState !== 'hidden') conferir() }
    window.addEventListener('focus', conferir)
    document.addEventListener('visibilitychange', aoVisivel)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', conferir)
      document.removeEventListener('visibilitychange', aoVisivel)
    }
  }, [])

  return hoje
}
