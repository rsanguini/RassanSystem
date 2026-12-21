// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ler = (r: string) => readFileSync(join(__dirname, '..', '..', r), 'utf8')

describe('canais do IPC', () => {
  it('ipc.ts (CANAIS e handlers) e preload expõem exatamente os mesmos métodos da Api, um para um', () => {
    const ipc = ler('src/main/ipc.ts')
    const inicio = ipc.indexOf('= [', ipc.indexOf('export const CANAIS'))
    const bloco = ipc.slice(inicio, ipc.indexOf(']', inicio))
    const canais = [...bloco.matchAll(/'(\w+)'/g)].map((m) => m[1])
    const preload = [...ler('src/preload/index.ts').matchAll(/(\w+): chamar\('(\w+)'\)/g)]
    expect(preload.every((m) => m[1] === m[2])).toBe(true)
    expect(new Set(canais).size).toBe(canais.length)
    expect([...preload.map((m) => m[1])].sort()).toEqual([...canais].sort())
    for (const n of ['registrarCotacao', 'concluirCotacao', 'registrarRenovacao', 'concluirRenovacao', 'registrarSinistro',
      'registrarCancelamento', 'confirmarCancelamento', 'desistirCancelamento', 'listarPedidosCancelamento']) {
      expect(canais).toContain(n)
      expect(ipc).toMatch(new RegExp(`\\n\\s+${n}: orcamento\\.${n},`))
    }
    // relatório mensal: todos os canais passam pelo serviço (que recusa antes de entrar) e não recebem caminho
    for (const n of ['previaRelatorio', 'gerarRelatorioPdf', 'listarRelatorios', 'abrirRelatorio', 'abrirPastaRelatorios']) {
      expect(canais).toContain(n)
      expect(ipc).toMatch(new RegExp(`\\n\\s+${n}: relatorios\\.\\w+,`))
    }
    expect(ipc).toMatch(/exigirAberto: \(\) => backup\.exigirAberto\(\)[^\n]*\n?[^\n]*imprimir: imprimirHtmlEmPdf/)
    expect(ipc).toMatch(/raiz: RAIZ_RELATORIOS/)
  })
})
