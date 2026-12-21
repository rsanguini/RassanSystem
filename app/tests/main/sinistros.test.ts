// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anexarPdf } from '@/main/arquivos'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { criarCliente } from '@/main/repos/clientes'
import { cancelarContrato, criarContrato, reativarContrato } from '@/main/repos/contratos'
import { listarDocumentosSinistro } from '@/main/repos/documentos'
import { moverParaLixeira } from '@/main/repos/lixeira'
import { marcarRenovacao, renovar } from '@/main/repos/renovacoes'
import {
  abrirSinistro, listarCancelados, listarSinistros, listarSinistrosDoContrato, mudarSituacaoSinistro, ValidacaoSinistro
} from '@/main/repos/sinistros'
import type { NovoContrato } from '@/shared/tipos'

let pasta: string
let raiz: string
let db: Db
let clienteId: number
let contratoId: number
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-sin-'))
  raiz = join(pasta, 'Clientes')
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
  clienteId = criarCliente(db, { tipo: 'pessoa', nome: 'Maria', telefone: '11 98888-7777' }, HOJE).id
  contratoId = contrato().id
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const contrato = (extra: Partial<NovoContrato> = {}) =>
  criarContrato(db, { clienteId, produto: 'automovel', seguradora: 'Porto', fim: '2027-12-20', camposProduto: { placa: 'ABC1D23' }, ...extra }, HOJE)
const sin = (extra: Record<string, unknown> = {}, hoje = HOJE) =>
  abrirSinistro(db, { contratoId, data: '2026-12-10', tipo: 'Colisão', ...extra } as never, hoje)
const erro = (f: () => unknown) => { try { f() } catch (e) { return e as Error } return undefined }
const pdf = (nome: string) => {
  mkdirSync(join(pasta, 'origem'), { recursive: true })
  const c = join(pasta, 'origem', nome)
  writeFileSync(c, Buffer.from('%PDF-1.4\ncorpo'))
  return c
}
const historico = (id: number) =>
  db.prepare(`SELECT evento, detalhe, em FROM historico WHERE entidade = 'sinistro' AND entidade_id = ? ORDER BY id`).all(id)

describe('abrirSinistro', () => {
  it('liga ao contrato, nasce "aberto", grava histórico e aparece na ficha', () => {
    const s = sin({ descricao: '  Batida no estacionamento  ' })
    expect(s).toMatchObject({ contratoId, data: '2026-12-10', tipo: 'Colisão', situacao: 'aberto', descricao: 'Batida no estacionamento', criadoEm: HOJE })
    expect(historico(s.id)).toEqual([{ evento: 'aberto', detalhe: null, em: HOJE }])
    expect(listarSinistrosDoContrato(db, contratoId)).toEqual([s])
    expect(listarSinistrosDoContrato(db, contrato().id)).toEqual([])
  })

  it('descrição é opcional (vazia vira null) e o tipo é aparado', () => {
    const s = sin({ tipo: '  Roubo  ', descricao: '   ' })
    expect(s.tipo).toBe('Roubo')
    expect(s.descricao).toBeNull()
  })

  it('aceita a data de hoje e recusa data futura e inválida', () => {
    expect(sin({ data: HOJE }).data).toBe(HOJE)
    expect(erro(() => sin({ data: '2026-12-21' }))).toBeInstanceOf(ValidacaoSinistro)
    expect(erro(() => sin({ data: '2026-12-21' }))?.message).toMatch(/depois de hoje/)
    expect(erro(() => sin({ data: '2026-02-30' }))).toBeInstanceOf(ValidacaoSinistro)
    expect(erro(() => sin({ data: '' }))).toBeInstanceOf(ValidacaoSinistro)
    expect(listarSinistros(db)).toHaveLength(1)
  })

  it('recusa tipo em branco ou ausente', () => {
    expect(erro(() => sin({ tipo: '   ' }))).toBeInstanceOf(ValidacaoSinistro)
    expect(erro(() => sin({ tipo: undefined }))?.message).toMatch(/tipo/i)
    expect(listarSinistros(db)).toHaveLength(0)
  })

  it('recusa contrato inexistente e cliente na Lixeira', () => {
    expect(erro(() => sin({ contratoId: 9999 }))?.message).toMatch(/Contrato não encontrado/)
    moverParaLixeira(db, clienteId, HOJE)
    expect(erro(() => sin())?.message).toMatch(/Lixeira/)
  })

  it('aceita contrato cancelado (a ocorrência foi durante a vigência)', () => {
    cancelarContrato(db, contratoId, '2026-12-15', 'Vendeu o carro')
    expect(sin({ data: '2026-12-01' }).situacao).toBe('aberto')
  })
})

describe('mudarSituacaoSinistro', () => {
  it('grava a situação e o histórico "de → para" na mesma operação', () => {
    const s = sin()
    mudarSituacaoSinistro(db, s.id, 'em_analise', '2026-12-21')
    mudarSituacaoSinistro(db, s.id, 'pago', '2026-12-22')
    expect(listarSinistrosDoContrato(db, contratoId)[0].situacao).toBe('pago')
    expect(historico(s.id)).toEqual([
      { evento: 'aberto', detalhe: null, em: HOJE },
      { evento: 'situacao', detalhe: 'aberto → em_analise', em: '2026-12-21' },
      { evento: 'situacao', detalhe: 'em_analise → pago', em: '2026-12-22' }
    ])
  })

  it('permite qualquer troca entre as cinco situações (inclusive reabrir)', () => {
    const s = sin()
    for (const a of ['encerrado', 'aberto', 'negado', 'em_analise'] as const) mudarSituacaoSinistro(db, s.id, a, HOJE)
    expect(listarSinistros(db)[0].situacao).toBe('em_analise')
  })

  it('recusa o mesmo valor, valor fora da lista (inclusive herdado) e sinistro inexistente, sem gravar histórico', () => {
    const s = sin()
    expect(erro(() => mudarSituacaoSinistro(db, s.id, 'aberto', HOJE))?.message).toBe('O sinistro já está nesta situação.')
    expect(erro(() => mudarSituacaoSinistro(db, s.id, 'foguete' as never, HOJE))).toBeInstanceOf(ValidacaoSinistro)
    expect(erro(() => mudarSituacaoSinistro(db, s.id, 'constructor' as never, HOJE))).toBeInstanceOf(ValidacaoSinistro)
    expect(erro(() => mudarSituacaoSinistro(db, 9999, 'pago', HOJE))?.message).toMatch(/não encontrado/)
    expect(historico(s.id)).toHaveLength(1)
  })

  it('recusa sinistro de cliente na Lixeira', () => {
    const s = sin()
    moverParaLixeira(db, clienteId, HOJE)
    expect(erro(() => mudarSituacaoSinistro(db, s.id, 'pago', HOJE))?.message).toMatch(/Lixeira/)
    expect(historico(s.id)).toHaveLength(1)
  })
})

describe('listarSinistros', () => {
  it('traz cliente, produto e seguradora e deixa de fora clientes na Lixeira', () => {
    const s = sin()
    const z = criarCliente(db, { tipo: 'pessoa', nome: 'Zé', telefone: '11 98888-7771' }, HOJE).id
    const cz = criarContrato(db, { clienteId: z, produto: 'celular', seguradora: 'Azul', fim: '2027-01-01' }, HOJE).id
    abrirSinistro(db, { contratoId: cz, data: '2026-12-01', tipo: 'Tela' }, HOJE)
    moverParaLixeira(db, z, HOJE)
    expect(listarSinistros(db)).toEqual([{ ...s, clienteId, clienteNome: 'Maria', produto: 'automovel', seguradora: 'Porto' }])
  })

  it('ordem: aberto e em análise primeiro (data crescente, empate por id); depois pago, negado e encerrado (data decrescente, empate por id)', () => {
    // inserção propositalmente embaralhada
    const a = (data: string, s: 'aberto' | 'em_analise' | 'pago' | 'negado' | 'encerrado') => {
      const x = sin({ data })
      if (s !== 'aberto') mudarSituacaoSinistro(db, x.id, s, HOJE)
      return x.id
    }
    const p1 = a('2026-11-01', 'pago')
    const o3 = a('2026-12-05', 'aberto')
    const e1 = a('2026-10-01', 'encerrado')
    const o1 = a('2026-09-15', 'em_analise')
    const n1 = a('2026-11-01', 'negado')
    const o2 = a('2026-12-05', 'em_analise')
    const p2 = a('2026-12-01', 'pago')
    const o0 = a('2026-09-15', 'aberto')
    expect(listarSinistros(db).map((i) => i.id)).toEqual([
      o1, o0, o3, o2, // abertos/em análise: mais antigo primeiro, empate pelo id
      p2, p1, n1, e1 // fechados: mais recente primeiro, empate pelo id
    ])
  })

  it('listarSinistrosDoContrato segue a mesma ordem', () => {
    const x = sin({ data: '2026-12-05' })
    const y = sin({ data: '2026-11-01' })
    const z = sin({ data: '2026-12-09' })
    mudarSituacaoSinistro(db, z.id, 'pago', HOJE)
    expect(listarSinistrosDoContrato(db, contratoId).map((i) => i.id)).toEqual([y.id, x.id, z.id])
  })
})

describe('PDFs de sinistro', () => {
  it('vai para a subpasta "Sinistros" com sinistro_id e contrato_id, e lista por sinistro', async () => {
    const s = sin()
    const d = await anexarPdf(db, raiz, {
      clienteId, sinistroId: s.id, origem: pdf('laudo.pdf'), tipo: 'outro', data: '2026-12-11', seguradora: 'Porto'
    })
    expect(d).toMatchObject({ sinistroId: s.id, contratoId, cotacaoId: null, tipo: 'outro' })
    expect(d.caminhoRelativo).toMatch(/^Maria\/Sinistros\/2026-12-11_Outro_Porto\.pdf$/)
    expect(existsSync(join(raiz, 'Maria', 'Sinistros', '2026-12-11_Outro_Porto.pdf'))).toBe(true)
    expect(listarDocumentosSinistro(db, s.id).map((x) => x.id)).toEqual([d.id])
    const outro = sin()
    expect(listarDocumentosSinistro(db, outro.id)).toEqual([])
  })

  it('só aceita tipo "outro" e não combina com contrato ou cotação', async () => {
    const s = sin()
    const base = { clienteId, sinistroId: s.id, origem: pdf('a.pdf'), data: '2026-12-11', seguradora: 'Porto' }
    await expect(anexarPdf(db, raiz, { ...base, tipo: 'apolice' })).rejects.toThrow(/outro/i)
    await expect(anexarPdf(db, raiz, { ...base, tipo: 'outro', contratoId })).rejects.toThrow(/ao mesmo tempo/)
    await expect(anexarPdf(db, raiz, { ...base, tipo: 'outro', cotacaoId: 1 })).rejects.toThrow(/ao mesmo tempo/)
    expect(existsSync(join(raiz, 'Maria', 'Sinistros'))).toBe(false)
  })

  it('recusa sinistro de outro cliente e sinistro inexistente', async () => {
    const s = sin()
    const b = criarCliente(db, { tipo: 'pessoa', nome: 'Bia', telefone: '11 98888-7772' }, HOJE).id
    const base = { sinistroId: s.id, origem: pdf('a.pdf'), tipo: 'outro' as const, data: '2026-12-11', seguradora: 'Porto' }
    await expect(anexarPdf(db, raiz, { ...base, clienteId: b })).rejects.toThrow(/Sinistro não encontrado para este cliente/)
    await expect(anexarPdf(db, raiz, { ...base, clienteId, sinistroId: 9999 })).rejects.toThrow(/Sinistro não encontrado/)
    expect(listarDocumentosSinistro(db, s.id)).toEqual([])
  })
})

describe('listarCancelados', () => {
  const novo = (nome: string, extra: Partial<NovoContrato> = {}) => {
    const c = criarCliente(db, { tipo: 'pessoa', nome, telefone: '11 98888-7771' }, HOJE).id
    return { clienteId: c, id: criarContrato(db, { clienteId: c, produto: 'celular', seguradora: 'Azul', fim: '2027-01-10', ...extra }, HOJE).id }
  }

  it('cancelado e não renovou aparecem juntos, cada um com o tipo, data e motivo certos', () => {
    cancelarContrato(db, contratoId, '2026-12-01', 'Vendeu o carro')
    const b = novo('Bia', { fim: '2026-11-30' })
    marcarRenovacao(db, b.id, 'nao_renovou')
    expect(listarCancelados(db)).toEqual([
      { contratoId, clienteId, clienteNome: 'Maria', produto: 'automovel', seguradora: 'Porto', tipo: 'cancelado', data: '2026-12-01', motivo: 'Vendeu o carro' },
      { contratoId: b.id, clienteId: b.clienteId, clienteNome: 'Bia', produto: 'celular', seguradora: 'Azul', tipo: 'nao_renovou', data: '2026-11-30', motivo: null }
    ])
  })

  it('"não renovou" com vigência seguinte (renovado_de) não aparece; ativo comum também não', () => {
    marcarRenovacao(db, contratoId, 'nao_renovou')
    expect(listarCancelados(db).map((i) => i.contratoId)).toEqual([contratoId])
    // o cliente acaba renovando: a vigência seguinte aponta para o contrato antigo
    renovar(db, contratoId, { inicio: '2027-12-20', fim: '2028-12-20' }, HOJE)
    expect(listarCancelados(db)).toEqual([])
  })

  it('reativar tira "cancelado" da lista (reativarContrato) e "não renovou" também (volta para sem contato)', () => {
    cancelarContrato(db, contratoId, '2026-12-01', 'x')
    const b = novo('Bia')
    marcarRenovacao(db, b.id, 'nao_renovou')
    expect(listarCancelados(db)).toHaveLength(2)
    reativarContrato(db, contratoId, HOJE)
    expect(listarCancelados(db).map((i) => i.contratoId)).toEqual([b.id])
    marcarRenovacao(db, b.id, 'sem_contato')
    expect(listarCancelados(db)).toEqual([])
  })

  it('deixa de fora clientes na Lixeira', () => {
    cancelarContrato(db, contratoId, '2026-12-01', 'x')
    const b = novo('Bia')
    marcarRenovacao(db, b.id, 'nao_renovou')
    moverParaLixeira(db, clienteId, HOJE)
    moverParaLixeira(db, b.clienteId, HOJE)
    expect(listarCancelados(db)).toEqual([])
  })

  it('ordem: data mais recente primeiro (as duas espécies misturadas), empate por contratoId decrescente', () => {
    const c1 = novo('C1', { fim: '2026-10-01' })
    marcarRenovacao(db, c1.id, 'nao_renovou') // 2026-10-01
    cancelarContrato(db, contratoId, '2026-12-01', 'a') // 2026-12-01
    const c2 = novo('C2')
    cancelarContrato(db, c2.id, '2026-11-15', 'b') // 2026-11-15
    const c3 = novo('C3', { fim: '2026-11-15' })
    marcarRenovacao(db, c3.id, 'nao_renovou') // empata com c2: maior id primeiro
    expect(listarCancelados(db).map((i) => i.contratoId)).toEqual([contratoId, c3.id, c2.id, c1.id])
  })
})
