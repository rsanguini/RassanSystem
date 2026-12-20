import { useEffect, useRef, type ReactNode } from 'react'
import { Botao, type VarianteBotao } from './Botao'

export interface ConfirmarProps {
  aberto: boolean
  titulo: string
  mensagem: string
  rotuloConfirmar: string
  /** 'perigo' (vermelho) por padrão; use 'primario' para ações sem risco */
  varianteConfirmar?: VarianteBotao
  /** campos extras (ex.: motivo e data); o primeiro elemento com data-foco-inicial recebe o foco */
  children?: ReactNode
  confirmarDesabilitado?: boolean
  aoConfirmar: () => void
  aoCancelar: () => void
}

const FOCAVEL = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

/**
 * Caixa de confirmação reutilizável (cancelar contrato, perder cotação, trocar vigência, Lixeira).
 * alertdialog modal: Tab circula só dentro dela, Esc cancela de qualquer ponto e o foco volta a quem a abriu.
 */
export function Confirmar({
  aberto, titulo, mensagem, rotuloConfirmar, varianteConfirmar = 'perigo', children,
  confirmarDesabilitado = false, aoConfirmar, aoCancelar
}: ConfirmarProps) {
  const caixa = useRef<HTMLDivElement>(null)
  const cancelar = useRef<HTMLButtonElement>(null)
  const aoCancelarRef = useRef(aoCancelar)
  aoCancelarRef.current = aoCancelar

  useEffect(() => {
    if (!aberto) return
    const abridor = document.activeElement as HTMLElement | null
    const inicial = caixa.current?.querySelector<HTMLElement>('[data-foco-inicial]') ?? cancelar.current
    inicial?.focus()

    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        aoCancelarRef.current()
        return
      }
      if (e.key !== 'Tab' || !caixa.current) return
      const itens = Array.from(caixa.current.querySelectorAll<HTMLElement>(FOCAVEL))
      if (itens.length === 0) return
      const primeiro = itens[0]
      const ultimo = itens[itens.length - 1]
      const ativo = document.activeElement
      const dentro = ativo instanceof Node && caixa.current.contains(ativo)
      if (!dentro) {
        e.preventDefault()
        ;(e.shiftKey ? ultimo : primeiro).focus()
      } else if (e.shiftKey && ativo === primeiro) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && ativo === ultimo) {
        e.preventDefault()
        primeiro.focus()
      }
    }
    document.addEventListener('keydown', aoTeclar)
    return () => {
      document.removeEventListener('keydown', aoTeclar)
      if (abridor && abridor.isConnected) abridor.focus()
    }
  }, [aberto])

  if (!aberto) return null
  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(27,39,51,0.5)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 50
      }}
    >
      <div
        ref={caixa}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmar-titulo"
        aria-describedby="confirmar-mensagem"
        style={{ background: '#fff', borderRadius: 14, padding: 28, maxWidth: 480, width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <h2 id="confirmar-titulo" style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#004182' }}>{titulo}</h2>
        <p id="confirmar-mensagem" style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: '#1B2733' }}>{mensagem}</p>
        {children}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 8 }}>
          <button
            ref={cancelar}
            type="button"
            onClick={aoCancelar}
            style={{ minHeight: 48, padding: '0 22px', fontSize: 16, fontWeight: 600, borderRadius: 10, background: '#fff', color: '#004182', border: '1px solid #004182', cursor: 'pointer' }}
          >
            Cancelar
          </button>
          <Botao variante={varianteConfirmar} disabled={confirmarDesabilitado} onClick={aoConfirmar} style={{ minHeight: 48 }}>
            {rotuloConfirmar}
          </Botao>
        </div>
      </div>
    </div>
  )
}
