// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { criarOrcamentoRapido, sugerirClientes, ValidacaoOrcamento } from '@/main/orcamentoRapido'
import { criarCliente, obterCliente } from '@/main/repos/clientes'
import { listarDocumentosCotacao } from '@/main/repos/cotacoes'
import { moverParaLixeira } from '@/main/repos/lixeira'

let pasta: string
let raiz: string
let db: Db
const HOJE = '2026-12-21'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-rapido-'))
  raiz = join(pasta, 'Clientes')
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const pdf = (nome: string, corpo = 'corpo') => {
  mkdirSync(join(pasta, 'origem'), { recursive: true })
  const c = join(pasta, 'origem', nome)
  writeFileSync(c, Buffer.from(`%PDF-1.4\n${corpo}`))
  return c
}
const hash = (c: string) => createHash('sha256').update(readFileSync(c)).digest('hex')
const contar = (tabela: string) => (db.prepare(`SELECT count(*) n FROM ${tabela}`).get() as { n: number }).n
const erro = async (p: Promise<unknown>) => { try { await p } catch (e) { return e as Error } return undefined }

describe('criarOrcamentoRapido: cliente novo só com o nome', () => {
  it('cria cliente (sem contato), cotação enviada (retorno hoje+3) e copia os PDFs para Cotações', async () => {
    const a = pdf('a.pdf'), b = pdf('b.pdf', 'outro')
    const r = await criarOrcamentoRapido(db, raiz, { nome: '  Maria  Souza ', produto: 'automovel', pdfs: [a, b] }, HOJE)
    expect(r).toMatchObject({ clienteNome: 'Maria Souza', clienteCriado: true, produto: 'automovel', anexados: 2, falhas: [] })
    expect(obterCliente(db, r.clienteId)).toMatchObject({ nome: 'Maria Souza', telefone: null, email: null, documento: null })
    const cot = db.prepare('SELECT * FROM cotacoes WHERE id = ?').get(r.cotacaoId) as Record<string, unknown>
    expect(cot).toMatchObject({ cliente_id: r.clienteId, produto: 'automovel', etapa: 'enviada', retornar_em: '2026-12-24', criado_em: HOJE })
    const docs = listarDocumentosCotacao(db, r.cotacaoId)
    expect(docs).toHaveLength(2)
    expect(docs.every((d) => d.tipo === 'cotacao' && d.cotacaoId === r.cotacaoId && d.contratoId === null)).toBe(true)
    expect(docs.every((d) => d.caminhoRelativo.startsWith('Maria Souza/Cotações/'))).toBe(true)
    expect(readdirSync(join(raiz, 'Maria Souza', 'Cotações'))).toHaveLength(2)
  })

  it('a seguradora (opcional) entra no nome do arquivo e no registro; em branco vira SemSeguradora', async () => {
    const r1 = await criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'vida', seguradora: 'Porto Seguro', pdfs: [pdf('a.pdf')] }, HOJE)
    const d1 = listarDocumentosCotacao(db, r1.cotacaoId)[0]
    expect(d1.seguradora).toBe('Porto Seguro')
    expect(d1.caminhoRelativo).toBe('Ana/Cotações/2026-12-21_Cotacao_PortoSeguro.pdf')
    const r2 = await criarOrcamentoRapido(db, raiz, { nome: 'Bia', produto: 'vida', pdfs: [pdf('b.pdf')] }, HOJE)
    const d2 = listarDocumentosCotacao(db, r2.cotacaoId)[0]
    expect(d2.seguradora).toBeNull()
    expect(d2.caminhoRelativo).toBe('Bia/Cotações/2026-12-21_Cotacao_SemSeguradora.pdf')
  })

  it('a origem tem padrão (WhatsApp) e aceita outra', async () => {
    const r1 = await criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE)
    const r2 = await criarOrcamentoRapido(db, raiz, { nome: 'Bia', produto: 'vida', origem: 'indicacao', pdfs: [pdf('b.pdf')] }, HOJE)
    const o = (id: number) => (db.prepare('SELECT origem FROM cotacoes WHERE id = ?').get(id) as { origem: string }).origem
    expect(o(r1.cotacaoId)).toBe('whatsapp')
    expect(o(r2.cotacaoId)).toBe('indicacao')
  })

  it('os PDFs originais nunca são movidos nem alterados', async () => {
    const a = pdf('a.pdf', 'conteudo importante')
    const antes = hash(a)
    await criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'celular', pdfs: [a] }, HOJE)
    expect(existsSync(a)).toBe(true)
    expect(hash(a)).toBe(antes)
  })

  it('o mesmo arquivo escolhido duas vezes é copiado uma vez só', async () => {
    const a = pdf('a.pdf')
    const r = await criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'celular', pdfs: [a, a] }, HOJE)
    expect(r.anexados).toBe(1)
  })
})

describe('criarOrcamentoRapido: validação', () => {
  it.each(['', '   ', '\t\n'])('nome em branco (%j) é recusado com mensagem clara e nada é criado', async (nome) => {
    const e = await erro(criarOrcamentoRapido(db, raiz, { nome, produto: 'automovel', pdfs: [pdf('a.pdf')] }, HOJE))
    expect(e).toBeInstanceOf(ValidacaoOrcamento)
    expect(e!.message).toBe('Informe o nome do cliente.')
    expect(contar('clientes')).toBe(0)
    expect(contar('cotacoes')).toBe(0)
    expect(existsSync(raiz)).toBe(false)
  })

  it('sem nome nem cliente, produto inválido, sem PDF e data inválida: recusa antes de criar qualquer coisa', async () => {
    const a = pdf('a.pdf')
    expect((await erro(criarOrcamentoRapido(db, raiz, { produto: 'automovel', pdfs: [a] }, HOJE)))!.message).toBe('Informe o nome do cliente.')
    expect((await erro(criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'nada' as never, pdfs: [a] }, HOJE)))!.message).toBe('Escolha o produto.')
    expect((await erro(criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'vida', pdfs: [] }, HOJE)))!.message).toBe('Anexe pelo menos um PDF.')
    expect((await erro(criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'vida', pdfs: [a] }, '21/12/2026')))!.message).toBe('Data de hoje inválida.')
    expect(contar('clientes')).toBe(0)
    expect(contar('cotacoes')).toBe(0)
  })

  it('contato não é exigido (cliente sem telefone e sem e-mail)', async () => {
    const r = await criarOrcamentoRapido(db, raiz, { nome: 'Sem Contato', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE)
    expect(obterCliente(db, r.clienteId)).toMatchObject({ telefone: null, email: null })
  })

  it('cliente e cotação são transacionais: se a cotação falha, o cliente novo não fica', async () => {
    db.exec('CREATE TRIGGER falha BEFORE INSERT ON cotacoes BEGIN SELECT RAISE(ABORT, \'falhou\'); END')
    const e = await erro(criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE))
    expect(e).toBeDefined()
    expect(contar('clientes')).toBe(0)
    expect(contar('cotacoes')).toBe(0)
    expect(contar('documentos')).toBe(0)
  })
})

describe('criarOrcamentoRapido: cliente existente e homônimos', () => {
  it('com clienteId, usa o cliente existente (sem criar outro) e a pasta dele', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'João Silva', telefone: '11 98888-7777' }, HOJE)
    const r = await criarOrcamentoRapido(db, raiz, { clienteId: c.id, produto: 'residencial', pdfs: [pdf('a.pdf')] }, HOJE)
    expect(r).toMatchObject({ clienteId: c.id, clienteCriado: false, clienteNome: 'João Silva', anexados: 1 })
    expect(contar('clientes')).toBe(1)
    expect(readdirSync(raiz)).toEqual(['João Silva'])
  })

  it('o clienteId vence o nome digitado', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'João Silva' }, HOJE)
    const r = await criarOrcamentoRapido(db, raiz, { clienteId: c.id, nome: 'Outro Nome', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE)
    expect(r.clienteId).toBe(c.id)
    expect(contar('clientes')).toBe(1)
  })

  it('cliente inexistente ou na Lixeira por id é recusado', async () => {
    const a = pdf('a.pdf')
    expect((await erro(criarOrcamentoRapido(db, raiz, { clienteId: 999, produto: 'vida', pdfs: [a] }, HOJE)))!.message).toBe('Cliente não encontrado.')
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Lixo' }, HOJE)
    moverParaLixeira(db, c.id, HOJE)
    expect((await erro(criarOrcamentoRapido(db, raiz, { clienteId: c.id, produto: 'vida', pdfs: [a] }, HOJE)))!.message).toMatch(/Lixeira/)
    expect(contar('cotacoes')).toBe(0)
  })

  it('nome igual (sem acento/caixa) a um cliente existente NÃO cria duplicado em silêncio: pede a escolha', async () => {
    criarCliente(db, { tipo: 'pessoa', nome: 'José Antônio' }, HOJE)
    const e = await erro(criarOrcamentoRapido(db, raiz, { nome: ' jose  antonio ', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE))
    expect(e).toBeInstanceOf(ValidacaoOrcamento)
    expect(e!.message).toMatch(/Já existe cliente com este nome/)
    expect(contar('clientes')).toBe(1)
    expect(contar('cotacoes')).toBe(0)
  })

  it('"criar outro com o mesmo nome" cria cliente separado, com pasta própria (pastaLivre)', async () => {
    const a = await criarOrcamentoRapido(db, raiz, { nome: 'José Antônio', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE)
    const b = await criarOrcamentoRapido(db, raiz, { nome: 'José Antônio', criarOutro: true, produto: 'vida', pdfs: [pdf('b.pdf')] }, HOJE)
    expect(b.clienteId).not.toBe(a.clienteId)
    expect(b.clienteCriado).toBe(true)
    expect(contar('clientes')).toBe(2)
    expect(readdirSync(raiz).sort()).toEqual(['José Antônio', 'José Antônio (2)'])
    expect(listarDocumentosCotacao(db, b.cotacaoId)[0].caminhoRelativo.startsWith('José Antônio (2)/Cotações/')).toBe(true)
    expect(listarDocumentosCotacao(db, a.cotacaoId)[0].caminhoRelativo.startsWith('José Antônio/Cotações/')).toBe(true)
  })

  it('cliente da Lixeira com o mesmo nome não é reutilizado nem restaurado: cria outro, pasta separada', async () => {
    const velho = await criarOrcamentoRapido(db, raiz, { nome: 'Carla', produto: 'vida', pdfs: [pdf('a.pdf')] }, HOJE)
    moverParaLixeira(db, velho.clienteId, HOJE)
    const novo = await criarOrcamentoRapido(db, raiz, { nome: 'Carla', produto: 'vida', pdfs: [pdf('b.pdf')] }, HOJE)
    expect(novo.clienteId).not.toBe(velho.clienteId)
    expect(obterCliente(db, velho.clienteId)!.apagadoEm).not.toBeNull()
    expect(readdirSync(raiz).sort()).toEqual(['Carla', 'Carla (2)'])
  })
})

describe('criarOrcamentoRapido: falha em um PDF', () => {
  it('a cotação fica salva, os PDFs bons são anexados e os que falharam são listados pelo nome', async () => {
    const bom = pdf('bom.pdf', 'x')
    const falso = join(pasta, 'origem', 'falso.pdf')
    writeFileSync(falso, 'isto não é um PDF')
    const sumiu = join(pasta, 'origem', 'sumiu.pdf')
    const antesFalso = hash(falso)
    const r = await criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'vida', pdfs: [falso, bom, sumiu] }, HOJE)
    expect(r.anexados).toBe(1)
    expect(r.falhas.map((f) => f.nome)).toEqual(['falso.pdf', 'sumiu.pdf'])
    expect(r.falhas.every((f) => f.motivo.length > 0)).toBe(true)
    expect(contar('cotacoes')).toBe(1)
    expect(contar('clientes')).toBe(1)
    expect(listarDocumentosCotacao(db, r.cotacaoId)).toHaveLength(1)
    expect(readdirSync(join(raiz, 'Ana', 'Cotações'))).toHaveLength(1)
    expect(hash(falso)).toBe(antesFalso)
    expect(existsSync(bom)).toBe(true)
  })

  it('se todos os PDFs falham, a cotação ainda fica salva (anexados 0)', async () => {
    const falso = join(pasta, 'falso.pdf')
    writeFileSync(falso, 'nada')
    const r = await criarOrcamentoRapido(db, raiz, { nome: 'Ana', produto: 'vida', pdfs: [falso] }, HOJE)
    expect(r).toMatchObject({ anexados: 0, clienteCriado: true })
    expect(r.falhas).toHaveLength(1)
    expect(contar('cotacoes')).toBe(1)
  })
})

describe('sugerirClientes', () => {
  beforeEach(() => {
    criarCliente(db, { tipo: 'pessoa', nome: 'José Antônio', documento: '529.982.247-25' }, HOJE)
    criarCliente(db, { tipo: 'pessoa', nome: 'Joseane Lima' }, HOJE)
    criarCliente(db, { tipo: 'pessoa', nome: 'Maria José' }, HOJE)
    criarCliente(db, { tipo: 'pessoa', nome: 'Pedro' }, HOJE)
  })

  it('acha por parte do nome, sem acento nem caixa, exatos primeiro, depois quem começa com o texto', () => {
    const r = sugerirClientes(db, 'JOSE')
    expect(r.sugestoes.map((s) => s.nome)).toEqual(['José Antônio', 'Joseane Lima', 'Maria José'])
    expect(r.sugestoes.every((s) => !s.exato)).toBe(true)
  })

  it('marca o que bate exatamente (normalizado) e mostra CPF/produto para distinguir homônimos', async () => {
    const j = db.prepare("SELECT id FROM clientes WHERE nome = 'José Antônio'").get() as { id: number }
    await criarOrcamentoRapido(db, raiz, { clienteId: j.id, produto: 'automovel', pdfs: [pdf('a.pdf')] }, HOJE)
    await criarOrcamentoRapido(db, raiz, { nome: 'Jose Antonio', criarOutro: true, produto: 'vida', pdfs: [pdf('b.pdf')] }, HOJE)
    const r = sugerirClientes(db, ' jose  antonio')
    expect(r.sugestoes).toHaveLength(2)
    expect(r.sugestoes.every((s) => s.exato)).toBe(true)
    const [um, dois] = r.sugestoes
    expect(um).toMatchObject({ documento: '529.982.247-25', produto: 'automovel' })
    expect(dois).toMatchObject({ documento: null, produto: 'vida' })
  })

  it('não sugere clientes da Lixeira, mas avisa que há um com o mesmo nome', () => {
    const p = db.prepare("SELECT id FROM clientes WHERE nome = 'Pedro'").get() as { id: number }
    moverParaLixeira(db, p.id, HOJE)
    expect(sugerirClientes(db, 'pedro')).toEqual({ sugestoes: [], naLixeira: true })
    expect(sugerirClientes(db, 'ped').naLixeira).toBe(false) // só o nome exato conta
  })

  it('texto vazio devolve nada; limita a 8 sugestões', () => {
    expect(sugerirClientes(db, '  ')).toEqual({ sugestoes: [], naLixeira: false })
    for (let i = 0; i < 12; i++) criarCliente(db, { tipo: 'pessoa', nome: `Zeca ${i}` }, HOJE)
    expect(sugerirClientes(db, 'zeca').sugestoes).toHaveLength(8)
  })
})
