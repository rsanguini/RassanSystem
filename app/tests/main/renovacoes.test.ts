// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { criarCliente } from '@/main/repos/clientes'
import { cancelarContrato, criarContrato, obterContrato, ValidacaoContrato } from '@/main/repos/contratos'
import { moverParaLixeira } from '@/main/repos/lixeira'
import {
  contarCotacoesParaRetornar, contarInicio, listarRenovaveis, marcarRenovacao, renovar
} from '@/main/repos/renovacoes'
import type { NovoContrato } from '@/shared/tipos'

let pasta: string
let db: Db
let clienteId: number
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-ren-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
  clienteId = criarCliente(db, { tipo: 'pessoa', nome: 'Maria', telefone: '11 98888-7777' }, HOJE).id
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const ctr = (fim: string, extra: Partial<NovoContrato> = {}) =>
  criarContrato(db, { clienteId, produto: 'automovel', seguradora: 'Porto', fim, ...extra }, HOJE)
const erro = (f: () => unknown) => { try { f() } catch (e) { return e as Error } return undefined }
const ids = (hoje = HOJE, ate?: number) => listarRenovaveis(db, hoje, ate).map((i) => i.contratoId)

describe('listarRenovaveis', () => {
  it('limite: 60 dias entra, 61 não; hoje (0 dias) entra; ontem (vencido) entra', () => {
    const d60 = ctr('2027-02-18') // 60 dias após 2026-12-20
    const d61 = ctr('2027-02-19')
    const hojeC = ctr(HOJE)
    const ontem = ctr('2026-12-19')
    expect(ids()).toEqual(expect.arrayContaining([d60.id, hojeC.id, ontem.id]))
    expect(ids()).not.toContain(d61.id)
  })

  it('parâmetro ate muda o limite (boundary 60 vs 61)', () => {
    const d61 = ctr('2027-02-19')
    expect(ids(HOJE, 60)).not.toContain(d61.id)
    expect(ids(HOJE, 61)).toContain(d61.id)
  })

  it('vigência que termina em 29/02 conta os dias corretamente', () => {
    const c = ctr('2028-02-29')
    expect(ids('2028-02-29')).toContain(c.id) // 0 dias
    expect(ids('2028-03-01')).toContain(c.id) // vencido ontem
    expect(ids('2027-12-31')).toContain(c.id) // 60 dias
    expect(ids('2027-12-30')).not.toContain(c.id) // 61 dias
  })

  it('devolve campos do item, com nome do cliente e id do cliente', () => {
    const c = ctr('2027-01-10', { seguradora: 'Amil', produto: 'celular' })
    expect(listarRenovaveis(db, HOJE)).toEqual([{
      contratoId: c.id, clienteId, clienteNome: 'Maria', produto: 'celular', seguradora: 'Amil',
      fim: '2027-01-10', situacao: 'sem_contato'
    }])
  })

  it('exclui contratos cancelados e contratos de clientes na Lixeira', () => {
    const cancelado = ctr('2027-01-10')
    cancelarContrato(db, cancelado.id, HOJE, 'Preço')
    const outro = criarCliente(db, { tipo: 'pessoa', nome: 'Zé', telefone: '11 98888-7771' }, HOJE).id
    const doOutro = criarContrato(db, { clienteId: outro, produto: 'vida', seguradora: 'X', fim: '2027-01-11' }, HOJE)
    moverParaLixeira(db, outro, HOJE)
    const ok = ctr('2027-01-12')
    expect(ids()).toEqual([ok.id])
    expect(ids()).not.toContain(doOutro.id)
  })

  it('já renovado (com sucessor) sai da lista; renovado/não renovou sem sucessor continuam para "concluídos"', () => {
    const a = ctr('2027-01-10')
    const b = ctr('2027-01-11')
    const c = ctr('2027-01-12')
    db.prepare("UPDATE contratos SET situacao_renovacao = 'renovado' WHERE id = ?").run(b.id) // dado antigo, sem sucessor
    marcarRenovacao(db, c.id, 'nao_renovou')
    renovar(db, a.id, { inicio: '2027-01-10', fim: '2028-01-10' }, HOJE)
    const lista = listarRenovaveis(db, HOJE)
    expect(lista.map((i) => i.contratoId)).toEqual([b.id, c.id])
    expect(lista.map((i) => i.situacao)).toEqual(['renovado', 'nao_renovou'])
  })

  it('ordena vencidos sem resposta primeiro', () => {
    const futuro = ctr('2027-01-10')
    const vencido = ctr('2026-12-01')
    expect(ids()).toEqual([vencido.id, futuro.id])
  })
})

describe('marcarRenovacao', () => {
  it('só muda a situação: não cria vigência nem cancela', () => {
    const a = ctr('2027-01-10')
    marcarRenovacao(db, a.id, 'em_negociacao')
    const depois = obterContrato(db, a.id)!
    expect(depois.situacaoRenovacao).toBe('em_negociacao')
    expect(depois.situacao).toBe('ativo')
    expect((db.prepare('SELECT COUNT(*) n FROM contratos').get() as { n: number }).n).toBe(1)
    marcarRenovacao(db, a.id, 'nao_renovou')
    expect(obterContrato(db, a.id)).toMatchObject({ situacaoRenovacao: 'nao_renovou', situacao: 'ativo' })
  })

  it('rejeita contrato inexistente, cancelado ou situação inválida', () => {
    const a = ctr('2027-01-10')
    expect(erro(() => marcarRenovacao(db, 999, 'em_negociacao'))).toBeInstanceOf(ValidacaoContrato)
    expect(erro(() => marcarRenovacao(db, a.id, 'xyz' as never))).toBeInstanceOf(ValidacaoContrato)
    cancelarContrato(db, a.id, HOJE, 'Preço')
    expect(erro(() => marcarRenovacao(db, a.id, 'em_negociacao'))).toBeInstanceOf(ValidacaoContrato)
  })

  it('"renovado" sem a nova vigência é recusado com mensagem clara e nada muda', () => {
    const a = ctr('2027-01-10')
    const e = erro(() => marcarRenovacao(db, a.id, 'renovado'))
    expect(e).toBeInstanceOf(ValidacaoContrato)
    expect((e as Error).message).toBe('Para marcar como renovado, cadastre a nova vigência (botão "Renovado").')
    expect(obterContrato(db, a.id)).toMatchObject({ situacaoRenovacao: 'sem_contato', situacao: 'ativo' })
  })

  it('"renovado" com a nova vigência já cadastrada é aceito', () => {
    const a = ctr('2027-01-10')
    renovar(db, a.id, { inicio: '2027-01-10', fim: '2028-01-10' }, HOJE)
    marcarRenovacao(db, a.id, 'renovado')
    expect(obterContrato(db, a.id)!.situacaoRenovacao).toBe('renovado')
  })
})

describe('renovar', () => {
  it('cria contrato novo ligado ao antigo; o antigo continua ativo, no histórico e marcado renovado', () => {
    const velho = ctr('2027-01-10', {
      inicio: '2026-01-10', numeroApolice: 'AP1', formaPagamento: 'Cartão', premio: 1000,
      camposProduto: { placa: 'abc1d23', modelo: 'Gol' }
    })
    const novo = renovar(db, velho.id, { inicio: '2027-01-10', fim: '2028-01-10', premio: 1200.5 }, HOJE)
    expect(novo.id).not.toBe(velho.id)
    expect(novo).toMatchObject({
      clienteId, produto: 'automovel', seguradora: 'Porto', numeroApolice: null, inicio: '2027-01-10',
      fim: '2028-01-10', premio: 1200.5, formaPagamento: 'Cartão', situacao: 'ativo',
      situacaoRenovacao: 'sem_contato', camposProduto: { placa: 'ABC1D23', modelo: 'Gol' }
    })
    const lig = db.prepare('SELECT renovado_de FROM contratos WHERE id=?').get(novo.id) as { renovado_de: number }
    expect(lig.renovado_de).toBe(velho.id)
    expect(obterContrato(db, velho.id)).toMatchObject({ situacao: 'ativo', situacaoRenovacao: 'renovado', fim: '2027-01-10' })
    expect(ids()).not.toContain(velho.id)
    const hist = db.prepare("SELECT entidade_id, evento FROM historico WHERE evento='renovado' OR evento='criado' ORDER BY id").all()
    expect(hist).toEqual(expect.arrayContaining([{ entidade_id: velho.id, evento: 'renovado' }, { entidade_id: novo.id, evento: 'criado' }]))
  })

  it('seguradora padrão é a anterior; pode trocar; sem prêmio guarda null', () => {
    const a = ctr('2027-01-10')
    const n = renovar(db, a.id, { inicio: '2027-01-10', fim: '2028-01-10', seguradora: '  Azul ' }, HOJE)
    expect(n.seguradora).toBe('Azul')
    expect(n.premio).toBeNull()
    const b = ctr('2027-01-10')
    expect(renovar(db, b.id, { inicio: '2027-01-10', fim: '2028-01-10', seguradora: '  ' }, HOJE).seguradora).toBe('Porto')
  })

  it('renovar duas vezes é rejeitado e não cria nada', () => {
    const a = ctr('2027-01-10')
    renovar(db, a.id, { inicio: '2027-01-10', fim: '2028-01-10' }, HOJE)
    const e = erro(() => renovar(db, a.id, { inicio: '2027-01-10', fim: '2029-01-10' }, HOJE))
    expect(e).toBeInstanceOf(ValidacaoContrato)
    expect((db.prepare('SELECT COUNT(*) n FROM contratos').get() as { n: number }).n).toBe(2)
  })

  it('valida datas, ordem, fim depois da anterior, prêmio, contrato cancelado e cliente na Lixeira', () => {
    const a = ctr('2027-01-10')
    const r = (n: Parameters<typeof renovar>[2]) => erro(() => renovar(db, a.id, n, HOJE))
    expect(r({ inicio: '2027-02-30', fim: '2028-01-10' })).toBeInstanceOf(ValidacaoContrato)
    expect(r({ inicio: '2027-01-10', fim: '' })).toBeInstanceOf(ValidacaoContrato)
    expect(r({ inicio: '2028-01-11', fim: '2028-01-10' })?.message).toMatch(/início/i)
    expect(r({ inicio: '2027-01-10', fim: '2027-01-10' })?.message).toBe('A nova vigência precisa terminar depois da anterior.')
    expect(r({ inicio: '2026-01-10', fim: '2026-12-31' })?.message).toBe('A nova vigência precisa terminar depois da anterior.')
    expect(r({ inicio: '2027-01-10', fim: '2028-01-10', premio: -1 })).toBeInstanceOf(ValidacaoContrato)
    expect(r({ inicio: '2027-01-10', fim: '2028-01-10', premio: NaN })).toBeInstanceOf(ValidacaoContrato)
    expect(erro(() => renovar(db, 999, { inicio: '2027-01-10', fim: '2028-01-10' }, HOJE))).toBeInstanceOf(ValidacaoContrato)
    cancelarContrato(db, a.id, HOJE, 'Preço')
    expect(r({ inicio: '2027-01-10', fim: '2028-01-10' })).toBeInstanceOf(ValidacaoContrato)
    const b = ctr('2027-01-10')
    moverParaLixeira(db, clienteId, HOJE)
    expect(erro(() => renovar(db, b.id, { inicio: '2027-01-10', fim: '2028-01-10' }, HOJE))).toBeInstanceOf(ValidacaoContrato)
    expect((db.prepare('SELECT COUNT(*) n FROM contratos').get() as { n: number }).n).toBe(2)
  })

  it('é atômico: falha depois de inserir o novo desfaz tudo e o contrato antigo fica intacto', () => {
    const a = ctr('2027-01-10')
    db.exec(`CREATE TRIGGER falha BEFORE UPDATE ON contratos WHEN NEW.situacao_renovacao = 'renovado'
             BEGIN SELECT RAISE(ABORT, 'falha forçada'); END`)
    expect(erro(() => renovar(db, a.id, { inicio: '2027-01-10', fim: '2028-01-10' }, HOJE))?.message).toMatch(/falha forçada/)
    expect((db.prepare('SELECT COUNT(*) n FROM contratos').get() as { n: number }).n).toBe(1)
    expect(obterContrato(db, a.id)).toMatchObject({ situacaoRenovacao: 'sem_contato', situacao: 'ativo' })
    expect((db.prepare("SELECT COUNT(*) n FROM historico WHERE evento='renovado'").get() as { n: number }).n).toBe(0)
  })
})

describe('contarInicio', () => {
  it('conta até 30, 31 a 60, vencidos; ignora concluídos e fora de 60 dias', () => {
    ctr(HOJE) // 0 dias
    ctr('2027-01-19') // 30
    ctr('2027-01-20') // 31
    ctr('2027-02-18') // 60
    ctr('2027-02-19') // 61: fora
    ctr('2026-12-19') // vencido
    const feito = ctr('2027-01-05')
    marcarRenovacao(db, feito.id, 'nao_renovou')
    const n = contarInicio(db, HOJE)
    expect(n).toMatchObject({ ate30: 2, de31a60: 2, vencidos: 1 })
  })

  it('cotações para retornar: nova, enviada e aguardando com retornar_em até hoje, de clientes fora da Lixeira', () => {
    const ins = (etapa: string, cid = clienteId) =>
      db.prepare("INSERT INTO cotacoes (cliente_id, produto, origem, etapa, retornar_em, criado_em) VALUES (?, 'automovel', 'whatsapp', ?, ?, ?)").run(cid, etapa, HOJE, HOJE)
    for (const e of ['nova', 'enviada', 'aguardando', 'fechada', 'perdida']) ins(e)
    const z = criarCliente(db, { tipo: 'pessoa', nome: 'Zé', telefone: '11 98888-7771' }, HOJE).id
    ins('nova', z)
    moverParaLixeira(db, z, HOJE)
    expect(contarCotacoesParaRetornar(db, HOJE)).toBe(3)
    expect(contarInicio(db, HOJE).cotacoesParaRetornar).toBe(3)
  })
})
