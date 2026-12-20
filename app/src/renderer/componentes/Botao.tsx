import type { ButtonHTMLAttributes } from 'react'

export type VarianteBotao = 'primario' | 'secundario' | 'perigo'

export interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBotao
}

const estilos: Record<VarianteBotao, React.CSSProperties> = {
  primario: { backgroundColor: '#004182', color: '#FFFFFF', border: '1px solid #004182' },
  secundario: { backgroundColor: '#FFFFFF', color: '#004182', border: '1px solid #004182' },
  perigo: { backgroundColor: '#A4261C', color: '#FFFFFF', border: '1px solid #A4261C' }
}

export function Botao({ variante = 'primario', style, type = 'button', ...props }: BotaoProps) {
  return (
    <button
      type={type}
      {...props}
      style={{
        minHeight: '44px',
        padding: '0 20px',
        fontSize: '16px',
        fontWeight: 600,
        borderRadius: '10px',
        cursor: props.disabled ? 'not-allowed' : 'pointer',
        opacity: props.disabled ? 0.6 : 1,
        ...estilos[variante],
        ...style
      }}
    />
  )
}
