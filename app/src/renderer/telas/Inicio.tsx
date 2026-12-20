import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import type { ContagemInicio } from '@/shared/tipos'
import { useHoje } from '../useHoje'
import type { FiltroFaixa } from './Renovacoes'

export interface InicioProps {
  /** abre Renovações já filtrada */
  aoAbrirRenovacoes: (faixa: FiltroFaixa) => void
  aoAbrirCotacoes: () => void
}

const cartao: CSSProperties = { flex: '1 1 220px', background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }
const botaoCartao: CSSProperties = { minHeight: 44, background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: '#1B2733' }

export function Inicio({ aoAbrirRenovacoes, aoAbrirCotacoes }: InicioProps) {
  const hoje = useHoje()
  const [n, setN] = useState<ContagemInicio | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)

  useEffect(() => {
    const meu = ++pedido.current
    window.api
      .contarInicio(hoje)
      .then((r) => {
        if (meu !== pedido.current) return
        setN(r)
        setErro('')
      })
      .catch(() => meu === pedido.current && setErro('Não foi possível carregar o resumo.'))
  }, [hoje])

  const numero = (v: number | undefined) => (
    <span style={{ display: 'block', fontSize: 44, fontWeight: 800, color: '#004182', lineHeight: 1 }}>{v ?? '–'}</span>
  )
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, color: '#5B6672' }}>Hoje é {dataBR(hoje)}.</p>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div style={cartao}>
          <button type="button" onClick={() => aoAbrirRenovacoes('ate30')} style={botaoCartao}>
            {numero(n?.ate30)}
            <span style={{ display: 'block', marginTop: 8, fontWeight: 600 }}>Vencem em até 30 dias</span>
          </button>
          {n && n.vencidos > 0 && (
            <button
              type="button"
              onClick={() => aoAbrirRenovacoes('vencido')}
              style={{ background: '#FBE4E1', color: '#A4261C', border: 0, borderRadius: 999, padding: '0 16px', minHeight: 44, fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
            >
              {n.vencidos} {n.vencidos === 1 ? 'vencido' : 'vencidos'}
            </button>
          )}
        </div>
        <div style={cartao}>
          <button type="button" onClick={() => aoAbrirRenovacoes('de31a60')} style={botaoCartao}>
            {numero(n?.de31a60)}
            <span style={{ display: 'block', marginTop: 8, fontWeight: 600 }}>Vencem de 31 a 60 dias</span>
          </button>
        </div>
        <div style={cartao}>
          <button type="button" onClick={aoAbrirCotacoes} style={botaoCartao}>
            {numero(n?.cotacoesParaRetornar)}
            <span style={{ display: 'block', marginTop: 8, fontWeight: 600 }}>Cotações para retornar</span>
          </button>
        </div>
      </div>
    </section>
  )
}
