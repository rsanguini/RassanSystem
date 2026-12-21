// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { exigirHoje, limparFiltro } from '@/main/guardas'

describe('exigirHoje', () => {
  it('aceita uma data ISO válida', () => {
    expect(exigirHoje('2028-02-29')).toBe('2028-02-29')
  })
  it('falha em voz alta, em português, com data inválida ou de outro tipo', () => {
    for (const ruim of ['', '2027-02-30', '20/12/2026', undefined, null, 20261220]) {
      expect(() => exigirHoje(ruim)).toThrow('Data de hoje inválida.')
    }
  })
})

describe('limparFiltro', () => {
  it('mantém só texto e verdadeiro/falso', () => {
    expect(limparFiltro({ texto: 'ana', semContato: true, produto: 'automovel', x: 3, y: { a: 1 }, z: null, w: ['a'] }))
      .toEqual({ texto: 'ana', semContato: true, produto: 'automovel' })
  })
  it('qualquer coisa que não seja objeto vira filtro vazio', () => {
    for (const ruim of [undefined, null, 'ana', 5, ['a']]) expect(limparFiltro(ruim)).toEqual({})
  })
  it('corta texto enorme', () => {
    expect((limparFiltro<{ texto: string }>({ texto: 'a'.repeat(5000) })).texto).toHaveLength(200)
  })
})
