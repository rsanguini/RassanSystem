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
  gap: 8,
  fontWeight: 600,
  fontSize: 15
}

export const estiloErro: CSSProperties = { margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }

/** Fundo azul com a apresentação à esquerda e o cartão branco à direita (Login.dc.html). */
export function EstruturaAcesso({ children }: { children: ReactNode }) {
  return (
    <div className="acesso-pagina">
      <div className="acesso-conteudo">
        <div className="acesso-apresentacao">
          <img className="acesso-logo" src={logo} alt="Rassan Corretora de Seguros" />
          <div className="acesso-filete" />
          <h1 className="acesso-titulo">
            Tudo dos seus clientes <span style={{ color: '#A88E71' }}>num só lugar</span>
          </h1>
          <p className="acesso-subtexto">Vencimentos, cotações, renovações e documentos. Funciona sem internet.</p>
        </div>
        <main className="acesso-cartao">{children}</main>
      </div>
    </div>
  )
}

/** Aviso em destaque dentro do cartão (fundo areia, borda dourada). */
export const estiloAviso: CSSProperties = {
  background: '#F5EEE4',
  border: '1px solid #A88E71',
  borderRadius: 10,
  padding: '14px 16px',
  fontSize: 15,
  lineHeight: 1.5
}

export const estiloTitulo: CSSProperties = {
  margin: 0,
  fontSize: 24,
  fontWeight: 700,
  lineHeight: 1.25,
  letterSpacing: '-0.01em',
  color: '#004182'
}
export const estiloTexto: CSSProperties = { margin: 0, color: '#5B6672', fontSize: 16, lineHeight: 1.5 }
