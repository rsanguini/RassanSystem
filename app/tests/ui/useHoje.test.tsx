import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHoje } from '@/renderer/useHoje'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useHoje', () => {
  it('devolve a data local de hoje', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const { result } = renderHook(() => useHoje())
    expect(result.current).toBe('2026-12-20')
  })

  it('troca a data sozinho ao passar da meia-noite local, com o programa aberto', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 23, 59, 30))
    const { result } = renderHook(() => useHoje())
    expect(result.current).toBe('2026-12-20')
    act(() => { vi.advanceTimersByTime(20_000) })
    expect(result.current).toBe('2026-12-20')
    act(() => { vi.advanceTimersByTime(11_000) })
    expect(result.current).toBe('2026-12-21')
  })

  it('vira 28/02 → 29/02 → 01/03 em ano bissexto e continua agendando a virada seguinte', () => {
    vi.setSystemTime(new Date(2028, 1, 28, 23, 59, 59))
    const { result } = renderHook(() => useHoje())
    act(() => { vi.advanceTimersByTime(2_000) })
    expect(result.current).toBe('2028-02-29')
    act(() => { vi.advanceTimersByTime(24 * 3600 * 1000) })
    expect(result.current).toBe('2028-03-01')
  })

  it('recalcula ao voltar o foco da janela (computador que dormiu passou da meia-noite)', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 22, 0, 0))
    const { result } = renderHook(() => useHoje())
    vi.setSystemTime(new Date(2026, 11, 21, 8, 0, 0)) // relógio saltou sem o timer disparar
    expect(result.current).toBe('2026-12-20')
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(result.current).toBe('2026-12-21')
    vi.setSystemTime(new Date(2026, 11, 22, 8, 0, 0))
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(result.current).toBe('2026-12-22')
  })

  it('não usa UTC: 22h no fuso local ainda é o mesmo dia', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 22, 30, 0))
    const { result } = renderHook(() => useHoje())
    expect(result.current).toBe('2026-12-20')
  })

  it('limpa timer e ouvintes ao desmontar', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const { unmount } = renderHook(() => useHoje())
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
