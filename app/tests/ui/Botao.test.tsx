import { render, screen } from '@testing-library/react'
import { Botao } from '@/renderer/componentes/Botao'

describe('Botao', () => {
  it('renderiza o texto e altura mínima de 44px', () => {
    render(<Botao>Salvar</Botao>)
    const b = screen.getByRole('button', { name: 'Salvar' })
    expect(b).toBeInTheDocument()
    expect(b.style.minHeight).toBe('44px')
  })

  it('variante perigo usa a cor #A4261C', () => {
    render(<Botao variante="perigo">Cancelar contrato</Botao>)
    const b = screen.getByRole('button', { name: 'Cancelar contrato' })
    expect(b.style.backgroundColor).toBe('rgb(164, 38, 28)')
  })
})
