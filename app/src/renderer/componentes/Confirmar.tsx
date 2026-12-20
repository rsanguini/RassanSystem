import { useEffect, useRef } from 'react'
import { Botao, type VarianteBotao } from './Botao'

export interface ConfirmarProps {
  aberto: boolean
  titulo: string
  mensagem: string
  rotuloConfirmar: string
  /** 'perigo' (vermelho) por padrão; use 'primario' para ações sem risco */
  varianteConfirmar?: VarianteBotao
  aoConfirmar: () => void
  aoCancelar: () => void
}

/** Caixa de confirmação reutilizável (cancelar contrato, perder cotação, trocar vigência, Lixeira). */
export function Confirmar({
  aberto, titulo, mensagem, rotuloConfirmar, varianteConfirmar = 'perigo', aoConfirmar, aoCancelar
}: ConfirmarProps) {
  const cancelar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (aberto) cancelar.current?.focus()
  }, [aberto])
  if (!aberto) return null
  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(27,39,51,0.5)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 50
      }}
      onKeyDown={(e) => e.key === 'Escape' && aoCancelar()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-titulo"
        style={{ background: '#fff', borderRadius: 14, padding: 28, maxWidth: 480, width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <h2 id="confirmar-titulo" style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#004182' }}>{titulo}</h2>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: '#1B2733' }}>{mensagem}</p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 8 }}>
          <button
            ref={cancelar}
            type="button"
            onClick={aoCancelar}
            style={{ minHeight: 48, padding: '0 22px', fontSize: 16, fontWeight: 600, borderRadius: 10, background: '#fff', color: '#004182', border: '1px solid #004182', cursor: 'pointer' }}
          >
            Cancelar
          </button>
          <Botao variante={varianteConfirmar} onClick={aoConfirmar} style={{ minHeight: 48 }}>{rotuloConfirmar}</Botao>
        </div>
      </div>
    </div>
  )
}
