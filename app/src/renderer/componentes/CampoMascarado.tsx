import { useState, type CSSProperties } from 'react'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%', boxSizing: 'border-box' }
const rotuloEstilo: CSSProperties = { fontSize: 15, fontWeight: 600, color: '#1B2733' }

export interface CampoMascaradoProps {
  /** id do input (a ficha usa para focar o primeiro campo com erro) */
  id: string
  rotulo: string
  valor: string
  aoMudar: (valor: string) => void
  /** aplicada a cada digitação e ao colar; devolve o texto formatado */
  mascara?: (texto: string) => string
  /** mensagem de erro do valor atual ('' = sem erro); só aparece depois de sair do campo ou de tentar salvar */
  erro?: string
  /** true depois de uma tentativa de salvar: mostra o erro mesmo sem ter saído do campo */
  mostrarErro?: boolean
  /** reescreve o valor ao sair do campo (ex.: prêmio em R$) */
  formatarAoSair?: (valor: string) => string
  aoSair?: () => void
  /** tipo do input (padrão texto; 'date' e 'number' para datas e números) */
  tipo?: string
  inputMode?: 'text' | 'numeric' | 'tel' | 'decimal' | 'email'
  placeholder?: string
  dica?: string
  autoFocusInicial?: boolean
}

/** Campo de texto com máscara, erro embaixo (aria-invalid + aria-describedby) e validação ao sair. */
export function CampoMascarado({
  id, rotulo, valor, aoMudar, mascara, erro = '', mostrarErro = false, formatarAoSair, aoSair, tipo, inputMode, placeholder, dica, autoFocusInicial
}: CampoMascaradoProps) {
  const [tocado, setTocado] = useState(false)
  const visivel = Boolean(erro) && (tocado || mostrarErro)
  const idErro = `${id}-erro`
  const idDica = `${id}-dica`
  const descricao = [visivel ? idErro : '', dica ? idDica : ''].filter(Boolean).join(' ')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor={id} style={rotuloEstilo}>{rotulo}</label>
      <input
        id={id}
        type={tipo}
        value={valor}
        inputMode={inputMode}
        placeholder={placeholder}
        data-foco-inicial={autoFocusInicial ? '' : undefined}
        aria-invalid={visivel}
        aria-describedby={descricao || undefined}
        onChange={(e) => aoMudar(mascara ? mascara(e.target.value) : e.target.value)}
        onBlur={() => {
          setTocado(true)
          if (formatarAoSair) {
            const v = formatarAoSair(valor)
            if (v !== valor) aoMudar(v)
          }
          aoSair?.()
        }}
        style={{ ...campo, borderColor: visivel ? '#A4261C' : '#CFC7BB' }}
      />
      {dica && <span id={idDica} style={{ fontSize: 14, color: '#5B6672' }}>{dica}</span>}
      {visivel && <p id={idErro} style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
    </div>
  )
}
