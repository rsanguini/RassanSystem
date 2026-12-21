// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import {
  concluirCotacao, concluirRenovacao, confirmarCancelamento, desistirCancelamento, listarPedidosCancelamento, registrarCancelamento,
  registrarCotacao, registrarRenovacao, registrarSinistro, ValidacaoRegistro
} from '@/main/registro'
import { listarAtencao } from '@/main/repos/atencao'
import { criarCliente, obterCliente } from '@/main/repos/clientes'
import { cancelarContrato, criarContrato, obterContrato } from '@/main/repos/contratos'
import { criarCotacao, listarCotacoes } from '@/main/repos/cotacoes'
import { listarDocumentos, listarDocumentosCotacao, listarDocumentosSinistro } from '@/main/repos/documentos'
import { moverParaLixeira } from '@/main/repos/lixeira'
import { listarRenovaveis, marcarRenovacao } from '@/main/repos/renovacoes'
import { listarCancelados, listarSinistros } from '@/main/repos/sinistros'

let pasta: string
let raiz: string
let db: Db
const HOJE = '2026-12-21'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-registro-'))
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
const naoPdf = (nome: string) => {
  mkdirSync(join(pasta, 'origem'), { recursive: true })
  const c = join(pasta, 'origem', nome)
  writeFileSync(c, 'isto não é pdf')
  return c
}
const contar = (tabela: string) => (db.prepare(`SELECT count(*) n FROM ${tabela}`).get() as { n: number }).n
const erro = async (p: Promise<unknown> | (() => unknown)) => {
  try { await (typeof p === 'function' ? p() : p) } catch (e) { return e as Error }
  return undefined
}
const historicoDe = (entidade: string, id: number) =>
  db.prepare('SELECT evento, detalhe, em FROM historico WHERE entidade = ? AND entidade_id = ? ORDER BY id').all(entidade, id) as {
    evento: string; detalhe: string | null; em: string
  }[]

function clienteComContrato(nome = 'Ana', fim = '2027-01-10', produto: 'automovel' | 'vida' = 'automovel') {
  const c = criarCliente(db, { tipo: 'pessoa', nome }, '2026-01-01')
  const k = criarContrato(db, { clienteId: c.id, produto, seguradora: 'Porto', inicio: '2026-01-10', fim }, '2026-01-01')
  return { cliente: c, contrato: k }
}

describe('registrarCotacao', () => {
  it('em aberto, cliente novo com contato: cria cliente, cotação "enviada" (nunca "nova") com retorno hoje+3 e PDFs em Cotações', async () => {
    const r = await registrarCotacao(db, raiz, {
      nome: ' Maria  Souza ', contato: '(11) 98765-4321', produto: 'automovel', como: 'aberta', pdfs: [pdf('a.pdf')]
    }, HOJE)
    expect(r).toMatchObject({ clienteNome: 'Maria Souza', clienteCriado: true, anexados: 1, falhas: [] })
    expect(r.contratoId).toBeUndefined()
    expect(obterCliente(db, r.clienteId)).toMatchObject({ telefone: '+55 (11) 98765-4321', email: null })
    const cot = listarCotacoes(db, HOJE)[0]
    expect(cot).toMatchObject({ id: r.cotacaoId, etapa: 'enviada', retornarEm: '2026-12-24' })
    expect(listarDocumentosCotacao(db, r.cotacaoId!)).toHaveLength(1)
    expect(historicoDe('cotacao', r.cotacaoId!)).toEqual([{ evento: 'registrada', detalhe: 'Em aberto', em: HOJE }])
  })

  it('em aberto aceita sem PDF, com retorno escolhido; contato com @ vira e-mail', async () => {
    const r = await registrarCotacao(db, raiz, {
      nome: 'Bia', contato: 'bia@exemplo.com', produto: 'vida', como: 'aberta', retornarEm: '2027-01-05'
    }, HOJE)
    expect(r.anexados).toBe(0)
    expect(obterCliente(db, r.clienteId)).toMatchObject({ email: 'bia@exemplo.com', telefone: null })
    expect(listarCotacoes(db, HOJE)[0]).toMatchObject({ etapa: 'enviada', retornarEm: '2027-01-05' })
  })

  it('cliente já cadastrado: usa o id e não cria outro', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Caio' }, HOJE)
    const r = await registrarCotacao(db, raiz, { clienteId: c.id, produto: 'celular', como: 'aberta' }, HOJE)
    expect(r).toMatchObject({ clienteId: c.id, clienteCriado: false })
    expect(contar('clientes')).toBe(1)
  })

  it('já fechada: cria o contrato, fecha a cotação e liga os PDFs à cotação e ao contrato (pasta Cotações)', async () => {
    const r = await registrarCotacao(db, raiz, {
      nome: 'Dora', produto: 'automovel', como: 'fechada', pdfs: [pdf('apolice.pdf')],
      contrato: { seguradora: 'Azul', inicio: '2026-12-20', fim: '2027-12-20', premio: 1500.5 }
    }, HOJE)
    expect(r.contratoId).toBeDefined()
    expect(obterContrato(db, r.contratoId!)).toMatchObject({ seguradora: 'Azul', fim: '2027-12-20', premio: 1500.5, situacao: 'ativo' })
    expect(listarCotacoes(db, HOJE)[0]).toMatchObject({ etapa: 'fechada', contratoId: r.contratoId })
    const docs = listarDocumentos(db, r.clienteId)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ cotacaoId: r.cotacaoId, contratoId: r.contratoId, tipo: 'cotacao', seguradora: 'Azul' })
    expect(docs[0].caminhoRelativo).toMatch(/^Dora\/Cotações\//)
  })

  it('já fechada exige PDF e dados do contrato; contrato inválido desfaz cliente e cotação', async () => {
    expect((await erro(registrarCotacao(db, raiz, { nome: 'Eva', produto: 'vida', como: 'fechada', contrato: { seguradora: 'X', fim: '2027-01-01' } }, HOJE)))?.message)
      .toMatch(/anexe o PDF/)
    expect((await erro(registrarCotacao(db, raiz, { nome: 'Eva', produto: 'vida', como: 'fechada', pdfs: [pdf('a.pdf')] }, HOJE)))?.message)
      .toMatch(/dados do contrato/)
    const e = await erro(registrarCotacao(db, raiz, {
      nome: 'Eva', produto: 'vida', como: 'fechada', pdfs: [pdf('a.pdf')], contrato: { seguradora: '', fim: '2027-01-01' }
    }, HOJE))
    expect(e?.message).toMatch(/seguradora/)
    expect(contar('clientes')).toBe(0)
    expect(contar('cotacoes')).toBe(0)
    expect(contar('contratos')).toBe(0)
    expect(existsAlgo()).toBe(false)
  })

  it('perdida: exige motivo e grava a cotação como perdida', async () => {
    expect((await erro(registrarCotacao(db, raiz, { nome: 'Fábio', produto: 'vida', como: 'perdida' }, HOJE)))?.message).toMatch(/motivo/)
    const r = await registrarCotacao(db, raiz, { nome: 'Fábio', produto: 'vida', como: 'perdida', motivo: 'Preço' }, HOJE)
    expect(listarCotacoes(db, HOJE)[0]).toMatchObject({ id: r.cotacaoId, etapa: 'perdida', motivoPerda: 'Preço' })
  })

  it('PDF que falha não desfaz o registro: entra em falhas e os outros são anexados', async () => {
    const r = await registrarCotacao(db, raiz, {
      nome: 'Gil', produto: 'automovel', como: 'fechada', pdfs: [pdf('bom.pdf'), naoPdf('ruim.pdf')],
      contrato: { seguradora: 'Porto', fim: '2027-12-01' }
    }, HOJE)
    expect(r.anexados).toBe(1)
    expect(r.falhas).toEqual([{ nome: 'ruim.pdf', motivo: 'O arquivo não é um PDF.' }])
    expect(listarCotacoes(db, HOJE)[0].etapa).toBe('fechada')
  })

  it('nome igual ao de cliente existente: recusa sem criarOutro; cliente da Lixeira é recusado pelo id', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Hugo' }, HOJE)
    expect((await erro(registrarCotacao(db, raiz, { nome: 'hugo', produto: 'vida', como: 'aberta' }, HOJE)))?.message).toMatch(/Já existe cliente/)
    await registrarCotacao(db, raiz, { nome: 'Hugo', criarOutro: true, produto: 'vida', como: 'aberta' }, HOJE)
    expect(contar('clientes')).toBe(2)
    moverParaLixeira(db, c.id, HOJE)
    expect((await erro(registrarCotacao(db, raiz, { clienteId: c.id, produto: 'vida', como: 'aberta' }, HOJE)))?.message).toMatch(/Lixeira/)
  })

  it('contato inválido recusa sem gravar nada; "hoje" inválido e "como" desconhecido são recusados', async () => {
    expect((await erro(registrarCotacao(db, raiz, { nome: 'Iris', contato: '123', produto: 'vida', como: 'aberta' }, HOJE)))).toBeInstanceOf(Error)
    expect(contar('clientes')).toBe(0)
    expect(await erro(registrarCotacao(db, raiz, { nome: 'Iris', produto: 'vida', como: 'aberta' }, '21/12/2026'))).toBeInstanceOf(ValidacaoRegistro)
    expect((await erro(registrarCotacao(db, raiz, { nome: 'Iris', produto: 'vida', como: 'nova' as never }, HOJE)))?.message).toMatch(/como está/)
  })
})

function existsAlgo() {
  try { return readdirSync(raiz).length > 0 } catch { return false }
}

describe('concluirCotacao ("Fechou")', () => {
  it('fecha a cotação em aberto com contrato e PDF ligado aos dois; histórico', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Ana' }, HOJE)
    const q = criarCotacao(db, { clienteId: c.id, produto: 'automovel', origem: 'whatsapp' }, HOJE)
    const r = await concluirCotacao(db, raiz, q.id, { contrato: { seguradora: 'Porto', fim: '2027-12-21' }, pdfs: [pdf('a.pdf')] }, HOJE)
    expect(listarCotacoes(db, HOJE)[0]).toMatchObject({ etapa: 'fechada', contratoId: r.contratoId })
    expect(listarDocumentos(db, c.id)[0]).toMatchObject({ cotacaoId: q.id, contratoId: r.contratoId })
    expect(historicoDe('cotacao', q.id).map((h) => h.evento)).toEqual(['fechada'])
  })

  it('exige PDF só se a cotação ainda não tem nenhum', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Ana' }, HOJE)
    const q = criarCotacao(db, { clienteId: c.id, produto: 'vida', origem: 'whatsapp' }, HOJE)
    expect((await erro(concluirCotacao(db, raiz, q.id, { contrato: { seguradora: 'Porto', fim: '2027-12-21' } }, HOJE)))?.message).toMatch(/PDF/)
    const r = await registrarCotacao(db, raiz, { clienteId: c.id, produto: 'vida', como: 'aberta', pdfs: [pdf('b.pdf')] }, HOJE)
    const ok = await concluirCotacao(db, raiz, r.cotacaoId!, { contrato: { seguradora: 'Porto', fim: '2027-12-21' } }, HOJE)
    expect(ok.anexados).toBe(0)
    expect(listarDocumentosCotacao(db, r.cotacaoId!)[0].contratoId).toBe(ok.contratoId)
  })

  it('recusa cotação já encerrada e cliente na Lixeira', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Ana' }, HOJE)
    const r = await registrarCotacao(db, raiz, { clienteId: c.id, produto: 'vida', como: 'perdida', motivo: 'Preço' }, HOJE)
    expect((await erro(concluirCotacao(db, raiz, r.cotacaoId!, { contrato: { seguradora: 'P', fim: '2027-12-21' }, pdfs: [pdf('a.pdf')] }, HOJE)))?.message)
      .toMatch(/encerrada/)
    const q = criarCotacao(db, { clienteId: c.id, produto: 'vida', origem: 'whatsapp' }, HOJE)
    moverParaLixeira(db, c.id, HOJE)
    expect((await erro(concluirCotacao(db, raiz, q.id, { contrato: { seguradora: 'P', fim: '2027-12-21' }, pdfs: [pdf('a.pdf')] }, HOJE)))?.message)
      .toMatch(/Lixeira/)
    expect(contar('contratos')).toBe(0)
  })
})

describe('registrarRenovacao', () => {
  it('já renovada: cria a nova vigência (a anterior vira "renovado") e anexa o PDF ao contrato novo', async () => {
    const { contrato } = clienteComContrato()
    const r = await registrarRenovacao(db, raiz, {
      contratoId: contrato.id, como: 'renovada', nova: { inicio: '2027-01-10', fim: '2028-01-10', premio: 900 }, pdfs: [pdf('ap.pdf')]
    }, HOJE)
    expect(r.contratoId).not.toBe(contrato.id)
    expect(obterContrato(db, contrato.id)!.situacaoRenovacao).toBe('renovado')
    expect(obterContrato(db, r.contratoId!)).toMatchObject({ inicio: '2027-01-10', fim: '2028-01-10', premio: 900 })
    expect(listarDocumentos(db, r.clienteId)[0]).toMatchObject({ contratoId: r.contratoId, tipo: 'apolice' })
    expect(r.anexados).toBe(1)
  })

  it('já renovada sem PDF também vale; PDF ruim vai para falhas', async () => {
    const { contrato } = clienteComContrato()
    const r = await registrarRenovacao(db, raiz, {
      contratoId: contrato.id, como: 'renovada', nova: { inicio: '2027-01-10', fim: '2028-01-10' }, pdfs: [naoPdf('x.pdf')]
    }, HOJE)
    expect(r.falhas).toHaveLength(1)
    expect(obterContrato(db, contrato.id)!.situacaoRenovacao).toBe('renovado')
  })

  it('em andamento: marca a situação com anotação e retorno, aparece em Renovações mesmo fora dos 60 dias, com histórico', async () => {
    const { contrato } = clienteComContrato('Ana', '2027-06-30')
    expect(listarRenovaveis(db, HOJE)).toHaveLength(0)
    await registrarRenovacao(db, raiz, {
      contratoId: contrato.id, como: 'andamento', situacao: 'em_negociacao', nota: 'Quer desconto', retornarEm: '2026-12-28'
    }, HOJE)
    expect(listarRenovaveis(db, HOJE)).toEqual([expect.objectContaining({
      contratoId: contrato.id, situacao: 'em_negociacao', retornarEm: '2026-12-28', nota: 'Quer desconto'
    })])
    expect(historicoDe('contrato', contrato.id).at(-1)).toEqual({ evento: 'renovacao_andamento', detalhe: 'Em negociação — Quer desconto', em: HOJE })
    // concluir depois: não renovou tira a data de retorno
    await concluirRenovacao(db, raiz, contrato.id, { como: 'nao_renovou' }, HOJE)
    expect(obterContrato(db, contrato.id)).toMatchObject({ situacaoRenovacao: 'nao_renovou' })
    expect(obterContrato(db, contrato.id)!.renovacaoRetornarEm).toBeUndefined()
    expect(listarCancelados(db).map((i) => i.tipo)).toEqual(['nao_renovou'])
  })

  it('situação de andamento inválida, contrato cancelado, Lixeira e "hoje" inválido são recusados', async () => {
    const { cliente, contrato } = clienteComContrato()
    expect((await erro(registrarRenovacao(db, raiz, { contratoId: contrato.id, como: 'andamento', situacao: 'renovado' as never }, HOJE)))?.message)
      .toMatch(/aguardando/)
    expect(await erro(registrarRenovacao(db, raiz, { contratoId: contrato.id, como: 'andamento', situacao: 'em_negociacao' }, '2026-13-01')))
      .toBeInstanceOf(ValidacaoRegistro)
    cancelarContrato(db, contrato.id, HOJE, 'Vendeu')
    expect((await erro(registrarRenovacao(db, raiz, { contratoId: contrato.id, como: 'andamento', situacao: 'em_negociacao' }, HOJE)))?.message)
      .toMatch(/ativo/)
    const outro = criarContrato(db, { clienteId: cliente.id, produto: 'vida', seguradora: 'X', fim: '2027-01-01' }, HOJE)
    moverParaLixeira(db, cliente.id, HOJE)
    expect((await erro(registrarRenovacao(db, raiz, { contratoId: outro.id, como: 'renovada', nova: { inicio: '2027-01-01', fim: '2028-01-01' } }, HOJE)))?.message)
      .toMatch(/Lixeira/)
  })

  it('marcar outra situação pela tela limpa a anotação e o retorno', async () => {
    const { contrato } = clienteComContrato()
    await registrarRenovacao(db, raiz, { contratoId: contrato.id, como: 'andamento', situacao: 'aguardando_cliente', retornarEm: '2026-12-30' }, HOJE)
    marcarRenovacao(db, contrato.id, 'sem_contato')
    expect(obterContrato(db, contrato.id)!.renovacaoRetornarEm).toBeUndefined()
  })
})

describe('registrarSinistro', () => {
  it('aberto: fica em andamento, com PDF na pasta Sinistros', async () => {
    const { contrato } = clienteComContrato()
    const r = await registrarSinistro(db, raiz, { contratoId: contrato.id, data: '2026-12-20', tipo: 'Colisão', situacao: 'aberto', pdfs: [pdf('bo.pdf')] }, HOJE)
    expect(listarSinistros(db, { situacao: 'andamento' })).toEqual([expect.objectContaining({ id: r.sinistroId, situacao: 'aberto', tipo: 'Colisão' })])
    expect(listarDocumentosSinistro(db, r.sinistroId!)[0].caminhoRelativo).toMatch(/^Ana\/Sinistros\//)
    expect(historicoDe('sinistro', r.sinistroId!).map((h) => h.evento)).toEqual(['aberto'])
  })

  it('já encerrado (pago): grava aberto → pago no histórico e não aparece em andamento', async () => {
    const { contrato } = clienteComContrato()
    const r = await registrarSinistro(db, raiz, { contratoId: contrato.id, data: '2026-11-02', tipo: 'Roubo', descricao: 'Celular', situacao: 'pago' }, HOJE)
    expect(listarSinistros(db, { situacao: 'andamento' })).toEqual([])
    expect(listarSinistros(db)[0]).toMatchObject({ id: r.sinistroId, situacao: 'pago', descricao: 'Celular' })
    expect(historicoDe('sinistro', r.sinistroId!).map((h) => h.detalhe)).toEqual([null, 'aberto → pago'])
  })

  it('em análise; data futura, tipo vazio e situação inválida são recusados sem gravar', async () => {
    const { contrato } = clienteComContrato()
    await registrarSinistro(db, raiz, { contratoId: contrato.id, data: HOJE, tipo: 'Vidro', situacao: 'em_analise' }, HOJE)
    expect(listarSinistros(db)[0].situacao).toBe('em_analise')
    expect((await erro(registrarSinistro(db, raiz, { contratoId: contrato.id, data: '2026-12-22', tipo: 'X', situacao: 'aberto' }, HOJE)))?.message).toMatch(/depois de hoje/)
    expect((await erro(registrarSinistro(db, raiz, { contratoId: contrato.id, data: HOJE, tipo: ' ', situacao: 'aberto' }, HOJE)))?.message).toMatch(/tipo/)
    expect((await erro(registrarSinistro(db, raiz, { contratoId: contrato.id, data: HOJE, tipo: 'X', situacao: 'outra' as never }, HOJE)))?.message).toMatch(/como está/)
    expect(contar('sinistros')).toBe(1)
  })

  it('PDF que falha mantém o sinistro; Lixeira recusada', async () => {
    const { cliente, contrato } = clienteComContrato()
    const r = await registrarSinistro(db, raiz, { contratoId: contrato.id, data: HOJE, tipo: 'Vidro', situacao: 'aberto', pdfs: [naoPdf('f.pdf')] }, HOJE)
    expect(r.falhas).toEqual([{ nome: 'f.pdf', motivo: 'O arquivo não é um PDF.' }])
    expect(contar('sinistros')).toBe(1)
    moverParaLixeira(db, cliente.id, HOJE)
    expect((await erro(registrarSinistro(db, raiz, { contratoId: contrato.id, data: HOJE, tipo: 'Vidro', situacao: 'aberto' }, HOJE)))?.message).toMatch(/Lixeira/)
  })
})

describe('cancelamento: já cancelado ou pedido em andamento', () => {
  it('já cancelado usa o cancelamento de sempre (data e motivo)', () => {
    const { contrato } = clienteComContrato()
    registrarCancelamento(db, { contratoId: contrato.id, data: '2026-12-15', motivo: 'Vendeu o carro', como: 'cancelado' }, HOJE)
    expect(obterContrato(db, contrato.id)).toMatchObject({ situacao: 'cancelado', canceladoEm: '2026-12-15', motivoCancelamento: 'Vendeu o carro' })
  })

  it('pedido: contrato continua ativo, aparece nos pedidos e no Início; confirmar cancela e limpa o pedido', () => {
    const { contrato } = clienteComContrato()
    registrarCancelamento(db, { contratoId: contrato.id, data: '2026-12-18', motivo: 'Mudou de seguradora', como: 'pedido' }, HOJE)
    expect(obterContrato(db, contrato.id)).toMatchObject({ situacao: 'ativo', cancelamentoSolicitadoEm: '2026-12-18', cancelamentoPedidoMotivo: 'Mudou de seguradora' })
    expect(listarPedidosCancelamento(db)).toEqual([{
      contratoId: contrato.id, clienteId: contrato.clienteId, clienteNome: 'Ana', produto: 'automovel', seguradora: 'Porto',
      solicitadoEm: '2026-12-18', motivo: 'Mudou de seguradora'
    }])
    expect(listarCancelados(db)).toEqual([])
    const sec = listarAtencao(db, HOJE)
    expect(sec.map((s) => s.id).slice(0, 1)).toEqual(['cancelamentos'])
    expect(sec[0].itens[0]).toMatchObject({ clienteNome: 'Ana', data: '2026-12-18' })
    expect(() => registrarCancelamento(db, { contratoId: contrato.id, data: HOJE, motivo: 'x', como: 'pedido' }, HOJE)).toThrow(/Já existe um pedido/)
    confirmarCancelamento(db, contrato.id, HOJE, '', HOJE)
    expect(obterContrato(db, contrato.id)).toMatchObject({ situacao: 'cancelado', canceladoEm: HOJE, motivoCancelamento: 'Mudou de seguradora' })
    expect(obterContrato(db, contrato.id)!.cancelamentoSolicitadoEm).toBeUndefined()
    expect(listarPedidosCancelamento(db)).toEqual([])
    expect(historicoDe('contrato', contrato.id).map((h) => h.evento)).toEqual(['criado', 'cancelamento_solicitado', 'cancelado'])
  })

  it('desistir do pedido: continua ativo, sem pedido, com histórico', async () => {
    const { contrato } = clienteComContrato()
    registrarCancelamento(db, { contratoId: contrato.id, data: HOJE, motivo: 'Caro', como: 'pedido' }, HOJE)
    desistirCancelamento(db, contrato.id, HOJE)
    expect(obterContrato(db, contrato.id)).toMatchObject({ situacao: 'ativo' })
    expect(obterContrato(db, contrato.id)!.cancelamentoSolicitadoEm).toBeUndefined()
    expect(historicoDe('contrato', contrato.id).at(-1)).toEqual({ evento: 'cancelamento_desistido', detalhe: 'Caro', em: HOJE })
    expect((await erro(() => desistirCancelamento(db, contrato.id, HOJE)))?.message).toMatch(/não tem pedido/)
    expect((await erro(() => confirmarCancelamento(db, contrato.id, HOJE, 'x', HOJE)))?.message).toMatch(/não tem pedido/)
  })

  it('cancelar pela ficha também encerra o pedido em andamento', () => {
    const { contrato } = clienteComContrato()
    registrarCancelamento(db, { contratoId: contrato.id, data: HOJE, motivo: 'Caro', como: 'pedido' }, HOJE)
    cancelarContrato(db, contrato.id, HOJE, 'Caro')
    expect(listarPedidosCancelamento(db)).toEqual([])
  })

  it('recusa sem motivo, data inválida ou futura (pedido), contrato já cancelado, Lixeira e "hoje" inválido', async () => {
    const { cliente, contrato } = clienteComContrato()
    const r = (d: Partial<Parameters<typeof registrarCancelamento>[1]>, hoje = HOJE) =>
      erro(() => registrarCancelamento(db, { contratoId: contrato.id, data: HOJE, motivo: 'm', como: 'pedido', ...d }, hoje))
    expect((await r({ motivo: '  ' }))?.message).toMatch(/motivo/)
    expect((await r({ data: '2026-02-30' }))?.message).toMatch(/inválida/)
    expect((await r({ data: '2026-12-22' }))?.message).toMatch(/depois de hoje/)
    expect(await r({}, 'ontem')).toBeInstanceOf(ValidacaoRegistro)
    cancelarContrato(db, contrato.id, HOJE, 'x')
    expect((await r({ como: 'cancelado' }))?.message).toMatch(/já está cancelado/)
    const outro = criarContrato(db, { clienteId: cliente.id, produto: 'vida', seguradora: 'X', fim: '2027-01-01' }, HOJE)
    moverParaLixeira(db, cliente.id, HOJE)
    expect((await erro(() => registrarCancelamento(db, { contratoId: outro.id, data: HOJE, motivo: 'm', como: 'pedido' }, HOJE)))?.message).toMatch(/Lixeira/)
    expect(listarPedidosCancelamento(db)).toEqual([])
  })

  it('filtros dos pedidos: nome e produto', () => {
    const a = clienteComContrato('Ana')
    const b = clienteComContrato('Bruno', '2027-02-01', 'vida')
    for (const k of [a.contrato, b.contrato]) registrarCancelamento(db, { contratoId: k.id, data: HOJE, motivo: 'm', como: 'pedido' }, HOJE)
    expect(listarPedidosCancelamento(db, { texto: 'brun' }).map((i) => i.clienteNome)).toEqual(['Bruno'])
    expect(listarPedidosCancelamento(db, { produto: 'automovel' }).map((i) => i.clienteNome)).toEqual(['Ana'])
  })
})
