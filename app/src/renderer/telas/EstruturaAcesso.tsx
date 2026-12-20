import type { CSSProperties, ReactNode } from 'react'
import logo from '../assets/logo-branca.png'

export const estiloCampo: CSSProperties = {
  height: 48,
  border: '1px solid #CFC7BB',
  borderRadius: 10,
  padding: '0 16px',
  fontSize: 16,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
  color: '#1B2733'
}

export const estiloRotulo: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontWeight: 600,
  fontSize: 15
}

export const estiloErro: CSSProperties = { margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }

/** Fundo azul com a apresentação à esquerda e o cartão branco à direita (Login.dc.html). */
export function EstruturaAcesso({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        minHeight: '100%',
        background: '#004182',
        color: '#fff',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 96,
        padding: 64,
        boxSizing: 'border-box'
      }}
    >
      <div style={{ width: 520, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 28 }}>
        <img src={logo} alt="Rassan Corretora de Seguros" style={{ width: 300, height: 'auto' }} />
        <div style={{ height: 3, width: 80, background: '#A88E71' }} />
        <h1 style={{ margin: 0, fontSize: 64, lineHeight: 1.02, fontWeight: 800, letterSpacing: '-0.04em' }}>
          Tudo dos seus clientes <span style={{ color: '#A88E71' }}>num só lugar</span>
        </h1>
        <p style={{ margin: 0, fontSize: 20, lineHeight: 1.5, color: '#D6E0EC' }}>
          Vencimentos, cotações, renovações e documentos. Funciona sem internet.
        </p>
      </div>
      <main
        style={{
          width: 440,
          maxWidth: '100%',
          boxSizing: 'border-box',
          background: '#fff',
          color: '#1B2733',
          borderRadius: 20,
          padding: 40,
          display: 'flex',
          flexDirection: 'column',
          gap: 20
        }}
      >
        {children}
      </main>
    </div>
  )
}

export const estiloTitulo: CSSProperties = {
  margin: 0,
  fontSize: 26,
  fontWeight: 800,
  letterSpacing: '-0.02em',
  color: '#004182'
}
export const estiloTexto: CSSProperties = { margin: 0, color: '#5B6672', lineHeight: 1.5 }
