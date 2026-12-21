import '@testing-library/jest-dom/vitest'
import { beforeEach } from 'vitest'

// os filtros das telas ficam na memória da sessão: cada teste começa do zero
beforeEach(async () => {
  if (typeof window !== 'undefined') (await import('@/renderer/filtros')).esquecerFiltros()
})
