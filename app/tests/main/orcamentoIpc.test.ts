// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { criarServicoOrcamento } from '@/main/orcamentoIpc'
import { criarCliente } from '@/main/repos/clientes'

let pasta: string
let db: Db
let aberto: boolean
const HOJE = '2026-12-21'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-orc-ipc-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
  aberto = true
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const pdf = (nome: string) => {
  mkdirSync(join(pasta, 'origem'), { recursive: true })
  const c = join(pasta, 'origem', nome)
  writeFileSync(c, Buffer.from('%PDF-1.4\ncorpo'))
  return c
}
function criar(escolhidos: string[] = []) {
  const escolherArquivos = vi.fn().mockResolvedValue(escolhidos)
  const s = criarServicoOrcamento({
    db: () => db,
    raizClientes: join(pasta, 'Clientes'),
    exigirAberto: () => { if (!aberto) throw new Error('Entre no programa primeiro.') },
    escolherArquivos
  })
  return { s, escolherArquivos }
}
const erro = async (p: Promise<unknown>) => { try { await p } catch (e) { return e as Error } return undefined }

describe('escolherPdfs', () => {
  it('devolve só nome e código de uso único: nunca o caminho', async () => {
    const a = pdf('Cotação Porto.pdf')
    const { s } = criar([a])
    const r = await s.escolherPdfs()
    expect(r).toHaveLength(1)
    expect(r[0].nome).toBe('Cotação Porto.pdf')
    expect(r[0].token).toMatch(/^[0-9a-f-]{36}$/)
    expect(JSON.stringify(r)).not.toContain(pasta)
  })

  it('cancelar a caixa devolve lista vazia; nomes repetidos recebem códigos diferentes', async () => {
    expect(await criar([]).s.escolherPdfs()).toEqual([])
    const { s } = criar([pdf('a.pdf'), pdf('a.pdf')])
    const r = await s.escolherPdfs()
    expect(new Set(r.map((x) => x.token)).size).toBe(r.length)
  })

  it('recusa antes de entrar, sem nem abrir a caixa de diálogo', async () => {
    aberto = false
    const { s, escolherArquivos } = criar([pdf('a.pdf')])
    expect((await erro(s.escolherPdfs()))!.message).toBe('Entre no programa primeiro.')
    expect(escolherArquivos).not.toHaveBeenCalled()
  })
})

describe('criarOrcamentoRapido (canal)', () => {
  it('salva usando os códigos da caixa de diálogo e gasta os códigos (uso único)', async () => {
    const { s } = criar([pdf('a.pdf')])
    const [t] = await s.escolherPdfs()
    const r = await s.criarOrcamentoRapido({ nome: 'Ana', produto: 'vida', pdfs: [t.token] }, HOJE)
    expect(r).toMatchObject({ clienteCriado: true, anexados: 1, falhas: [] })
    const e = await erro(s.criarOrcamentoRapido({ nome: 'Bia', produto: 'vida', pdfs: [t.token] }, HOJE))
    expect(e!.message).toBe('Escolha os PDFs de novo.')
    expect(db.prepare('SELECT count(*) n FROM clientes').get()).toEqual({ n: 1 })
  })

  it('recusa caminho cru vindo do renderer (só vale o que a caixa de diálogo devolveu)', async () => {
    const { s } = criar()
    const e = await erro(s.criarOrcamentoRapido({ nome: 'Ana', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE))
    expect(e!.message).toBe('Escolha os PDFs de novo.')
    expect(db.prepare('SELECT count(*) n FROM clientes').get()).toEqual({ n: 0 })
  })

  it('recusa "hoje" inválido e antes de entrar; nada é criado', async () => {
    const { s } = criar([pdf('a.pdf')])
    const [t] = await s.escolherPdfs()
    for (const ruim of ['', '2027-02-30', '21/12/2026', undefined, null, 20261221]) {
      expect((await erro(s.criarOrcamentoRapido({ nome: 'Ana', produto: 'vida', pdfs: [t.token] }, ruim as never)))!.message).toBe('Data de hoje inválida.')
    }
    aberto = false
    expect((await erro(s.criarOrcamentoRapido({ nome: 'Ana', produto: 'vida', pdfs: [t.token] }, HOJE)))!.message).toBe('Entre no programa primeiro.')
    expect(db.prepare('SELECT count(*) n FROM clientes').get()).toEqual({ n: 0 })
  })

  it('erro de validação (ex.: homônimo) NÃO gasta os códigos: o usuário confirma e salva de novo', async () => {
    criarCliente(db, { tipo: 'pessoa', nome: 'Ana' }, HOJE)
    const { s } = criar([pdf('a.pdf')])
    const [t] = await s.escolherPdfs()
    const e = await erro(s.criarOrcamentoRapido({ nome: 'ana', produto: 'vida', pdfs: [t.token] }, HOJE))
    expect(e!.message).toMatch(/Já existe cliente/)
    const r = await s.criarOrcamentoRapido({ nome: 'ana', criarOutro: true, produto: 'vida', pdfs: [t.token] }, HOJE)
    expect(r.anexados).toBe(1)
  })

  it('pdfs que não é lista de textos é recusado', async () => {
    const { s } = criar()
    expect((await erro(s.criarOrcamentoRapido({ nome: 'Ana', produto: 'vida', pdfs: 'x' as never }, HOJE)))!.message).toBe('Anexe pelo menos um PDF.')
    expect((await erro(s.criarOrcamentoRapido({ nome: 'Ana', produto: 'vida', pdfs: [1, null] as never }, HOJE)))!.message).toBe('Anexe pelo menos um PDF.')
  })
})

describe('sugerirClientes (canal)', () => {
  it('só depois de entrar', async () => {
    criarCliente(db, { tipo: 'pessoa', nome: 'Ana' }, HOJE)
    const { s } = criar()
    expect((await s.sugerirClientes('an')).sugestoes.map((x) => x.nome)).toEqual(['Ana'])
    aberto = false
    expect((await erro(s.sugerirClientes('an')))!.message).toBe('Entre no programa primeiro.')
  })
})

describe('registro rápido (canais)', () => {
  const contrato = () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Ana' }, HOJE)
    return Number(db.prepare(`INSERT INTO contratos (cliente_id, produto, seguradora, inicio, fim, criado_em) VALUES (?, 'automovel', 'Porto', '', '2027-01-10', ?)`)
      .run(c.id, HOJE).lastInsertRowid)
  }

  it('registrarCotacao: PDFs só por código, código gasto depois de gravar; sem PDF também vale (em aberto)', async () => {
    const { s } = criar([pdf('a.pdf')])
    const [t] = await s.escolherPdfs()
    const r = await s.registrarCotacao({ nome: 'Ana', produto: 'vida', como: 'aberta', pdfs: [t.token] }, HOJE)
    expect(r).toMatchObject({ clienteCriado: true, anexados: 1 })
    expect((await erro(s.registrarCotacao({ nome: 'Bia', produto: 'vida', como: 'aberta', pdfs: [t.token] }, HOJE)))!.message).toBe('Escolha os PDFs de novo.')
    expect((await erro(s.registrarCotacao({ nome: 'Bia', produto: 'vida', como: 'aberta', pdfs: [pdf('b.pdf')] }, HOJE)))!.message).toBe('Escolha os PDFs de novo.')
    expect((await s.registrarCotacao({ nome: 'Bia', produto: 'vida', como: 'aberta' }, HOJE)).anexados).toBe(0)
  })

  it('erro de validação não gasta os códigos', async () => {
    const { s } = criar([pdf('a.pdf')])
    const [t] = await s.escolherPdfs()
    expect((await erro(s.registrarCotacao({ nome: 'Ana', produto: 'vida', como: 'fechada', pdfs: [t.token] }, HOJE)))!.message).toMatch(/contrato/)
    const r = await s.registrarCotacao({ nome: 'Ana', produto: 'vida', como: 'fechada', pdfs: [t.token], contrato: { seguradora: 'Porto', fim: '2027-12-01' } }, HOJE)
    expect(r.anexados).toBe(1)
  })

  it('todos recusam antes de entrar e com "hoje" inválido, sem gravar', async () => {
    const id = contrato()
    const { s } = criar()
    const chamadas: [string, (h: string) => Promise<unknown>][] = [
      ['registrarCotacao', (h) => s.registrarCotacao({ nome: 'Z', produto: 'vida', como: 'aberta' }, h)],
      ['concluirCotacao', (h) => s.concluirCotacao(1, { contrato: { seguradora: 'P', fim: '2027-01-01' } }, h)],
      ['registrarRenovacao', (h) => s.registrarRenovacao({ contratoId: id, como: 'andamento', situacao: 'em_negociacao' }, h)],
      ['concluirRenovacao', (h) => s.concluirRenovacao(id, { como: 'nao_renovou' }, h)],
      ['registrarSinistro', (h) => s.registrarSinistro({ contratoId: id, data: HOJE, tipo: 'Vidro', situacao: 'aberto' }, h)],
      ['registrarCancelamento', (h) => s.registrarCancelamento({ contratoId: id, data: HOJE, motivo: 'm', como: 'pedido' }, h)],
      ['confirmarCancelamento', (h) => s.confirmarCancelamento(id, HOJE, 'm', h)],
      ['desistirCancelamento', (h) => s.desistirCancelamento(id, h)]
    ]
    for (const [, f] of chamadas) expect((await erro(f('21/12/2026')))!.message).toBe('Data de hoje inválida.')
    aberto = false
    for (const [, f] of chamadas) expect((await erro(f(HOJE)))!.message).toBe('Entre no programa primeiro.')
    expect((await erro(s.listarPedidosCancelamento()))!.message).toBe('Entre no programa primeiro.')
    expect(db.prepare('SELECT count(*) n FROM sinistros').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT count(*) n FROM cotacoes').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT situacao_renovacao s, cancelamento_solicitado_em p FROM contratos').get()).toEqual({ s: 'sem_contato', p: null })
  })

  it('pedido de cancelamento: registrar, listar (filtro limpo) e desistir', async () => {
    const id = contrato()
    const { s } = criar()
    await s.registrarCancelamento({ contratoId: id, data: HOJE, motivo: 'Caro', como: 'pedido' }, HOJE)
    expect((await s.listarPedidosCancelamento({ texto: 'an', lixo: 5 } as never)).map((p) => p.contratoId)).toEqual([id])
    await s.desistirCancelamento(id, HOJE)
    expect(await s.listarPedidosCancelamento()).toEqual([])
  })
})
