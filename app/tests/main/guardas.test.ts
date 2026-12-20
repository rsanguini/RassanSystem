// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { exigirHoje } from '@/main/guardas'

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
