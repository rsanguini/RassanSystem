// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { buscaRapida, buscarClientes, criarCliente } from '@/main/repos/clientes'
import { cancelarContrato, criarContrato } from '@/main/repos/contratos'
import { alterarRetorno, criarCotacao, listarCotacoes, mudarEtapa } from '@/main/repos/cotacoes'
import { listarSeguradoras } from '@/main/repos/contratos'
import { listarLixeira, moverParaLixeira } from '@/main/repos/lixeira'
import { listarRenovaveis, marcarRenovacao } from '@/main/repos/renovacoes'
import { abrirSinistro, listarCancelados, listarSinistros, mudarSituacaoSinistro } from '@/main/repos/sinistros'
import type { NovoContrato } from '@/shared/tipos'

let pasta: string
let db: Db
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-fil-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const cli = (nome: string, extra: Record<string, unknown> = {}) =>
  criarCliente(db, { tipo: 'pessoa', nome, telefone: '11 98888-7777', ...extra } as never, HOJE).id
const ctr = (clienteId: number, fim: string, extra: Partial<NovoContrato> = {}) =>
  criarContrato(db, { clienteId, produto: 'automovel', seguradora: 'Porto Seguro', fim, ...extra }, HOJE)
const nomes = (r: { nome: string }[]) => r.map((x) => x.nome)
const buscar = (f: Parameters<typeof buscarClientes>[1]) => nomes(buscarClientes(db, f, HOJE))

describe('buscarClientes: texto', () => {
  let ana: number
  beforeEach(() => {
    ana = cli('Ana Conceição', { documento: '529.982.247-25', telefone: '11 91234-5678', email: 'Ana.C@Exemplo.com' })
    cli('Bruno Lima', { documento: '111.444.777-35', telefone: '19 98888-7777' })
    ctr(ana, '2027-06-01', { camposProduto: { placa: 'ABC1D23' } })
  })

  it('nome sem acento, sem caixa e com espaços a mais', () => {
    expect(buscar({ texto: 'conceicao' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: '  ANA   conc ' })).toEqual(['Ana Conceição'])
  })
  it('CPF digitado com ou sem pontuação (inclusive parcial)', () => {
    expect(buscar({ texto: '529.982.247-25' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: '52998224725' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: '982.247' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: '111444' })).toEqual(['Bruno Lima'])
  })
  it('telefone só com dígitos, com DDD ou com +55', () => {
    expect(buscar({ texto: '912345678' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: '(11) 91234-5678' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: '+55 (19) 98888' })).toEqual(['Bruno Lima'])
  })
  it('e-mail sem diferenciar caixa', () => {
    expect(buscar({ texto: 'ana.c@exemplo' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: 'EXEMPLO.COM' })).toEqual(['Ana Conceição'])
  })
  it('placa com ou sem traço, qualquer caixa', () => {
    expect(buscar({ texto: 'abc-1d23' })).toEqual(['Ana Conceição'])
    expect(buscar({ texto: 'ABC1D' })).toEqual(['Ana Conceição'])
  })
  it('sem resultado devolve lista vazia; cliente da Lixeira nunca aparece', () => {
    expect(buscar({ texto: 'zzz' })).toEqual([])
    moverParaLixeira(db, ana, HOJE)
    expect(buscar({ texto: 'conceicao' })).toEqual([])
  })
  it('texto com aspas e % é só texto (consulta parametrizada)', () => {
    expect(buscar({ texto: `'; DROP TABLE clientes; --` })).toEqual([])
    expect(buscar({ texto: '%' })).toEqual([])
    expect(buscar({ texto: 'ana' })).toEqual(['Ana Conceição'])
  })
})

describe('buscarClientes: filtros de contrato', () => {
  let ana: number, bia: number, caio: number, dora: number
  beforeEach(() => {
    ana = cli('Ana') // carro Porto vence em 10 dias + moto Azul em 2027-09
    ctr(ana, '2026-12-30', { produto: 'automovel', seguradora: 'Porto Seguro' })
    ctr(ana, '2027-09-01', { produto: 'celular', seguradora: 'Azul' })
    bia = cli('Bia', { telefone: undefined, email: undefined }) // sem contato; contrato vencido
    ctr(bia, '2026-12-01', { produto: 'automovel', seguradora: 'Azul' })
    caio = cli('Caio', { tipo: 'empresa', documento: '11.222.333/0001-81' }) // empresa, contrato cancelado
    const k = ctr(caio, '2027-05-01', { produto: 'empresarial', seguradora: 'Allianz' })
    cancelarContrato(db, k.id, '2026-12-10', 'Fechou a loja')
    dora = cli('Dora') // só plano de saúde ativo longe
    ctr(dora, '2027-12-01', { produto: 'convenios_saude', seguradora: 'Bradesco Seguros', camposProduto: { aniversario: '2025-03-01' } })
  })

  it('produto', () => {
    expect(buscar({ produto: 'automovel' })).toEqual(['Ana', 'Bia'])
    expect(buscar({ produto: 'convenios_saude' })).toEqual(['Dora'])
  })
  it('seguradora (sem acento nem caixa)', () => {
    expect(buscar({ seguradora: 'azul' })).toEqual(['Ana', 'Bia'])
    expect(buscar({ seguradora: 'PORTO SEGURO' })).toEqual(['Ana'])
  })
  it('produto e seguradora valem para o mesmo contrato', () => {
    expect(buscar({ produto: 'automovel', seguradora: 'Azul' })).toEqual(['Bia']) // Ana: carro é Porto, celular é Azul
  })
  it('situação: ativo, vencendo, vencido, cancelado', () => {
    expect(buscar({ situacaoContrato: 'vencendo' })).toEqual(['Ana'])
    expect(buscar({ situacaoContrato: 'vencido' })).toEqual(['Bia'])
    expect(buscar({ situacaoContrato: 'cancelado' })).toEqual(['Caio'])
    expect(buscar({ situacaoContrato: 'ativo' })).toEqual(['Ana', 'Dora'])
  })
  it('vencendo: hoje e 30 dias entram, 31 não; vencido: ontem entra, hoje não', () => {
    const e = cli('Eva'); ctr(e, '2027-01-19') // 30 dias
    const f = cli('Fabio'); ctr(f, '2027-01-20') // 31 dias
    const g = cli('Gil'); ctr(g, HOJE)
    const h = cli('Hugo'); ctr(h, '2026-12-19')
    expect(buscar({ situacaoContrato: 'vencendo' })).toEqual(['Ana', 'Eva', 'Gil'])
    expect(buscar({ situacaoContrato: 'vencido' })).toEqual(['Bia', 'Hugo'])
  })
  it('contrato já renovado não conta como vencido nem vencendo', () => {
    const k = ctr(bia, '2026-12-05', { produto: 'celular' })
    db.prepare('UPDATE contratos SET situacao_renovacao = ? WHERE id = ?').run('renovado', k.id)
    ctr(bia, '2027-12-05', { produto: 'celular' })
    db.prepare('UPDATE contratos SET renovado_de = ? WHERE id = (SELECT MAX(id) FROM contratos)').run(k.id)
    expect(buscar({ situacaoContrato: 'vencido', produto: 'celular' })).toEqual([])
  })
  it('sem contato e tipo', () => {
    expect(buscar({ semContato: true })).toEqual(['Bia'])
    expect(buscar({ tipo: 'empresa' })).toEqual(['Caio'])
    expect(buscar({ tipo: 'pessoa', semContato: true })).toEqual(['Bia'])
  })
  it('vence30 continua valendo (compatível com a tela antiga)', () => {
    expect(buscar({ vence30: true })).toEqual(['Ana'])
  })
  it('filtros se combinam com o texto', () => {
    expect(buscar({ produto: 'automovel', texto: 'bi' })).toEqual(['Bia'])
    expect(buscar({ produto: 'automovel', texto: 'dora' })).toEqual([])
  })
  it('ordenação por nome continua', () => {
    expect(buscar({})).toEqual(['Ana', 'Bia', 'Caio', 'Dora'])
  })
})

describe('buscaRapida', () => {
  it('até 8 sugestões, documento mascarado e produtos dos contratos ativos', () => {
    const a = cli('Ana Souza', { documento: '529.982.247-25' })
    ctr(a, '2027-06-01', { produto: 'automovel' })
    ctr(a, '2027-06-01', { produto: 'celular' })
    const k = ctr(a, '2027-06-01', { produto: 'viagem' })
    cancelarContrato(db, k.id, '2026-12-10', 'x')
    const r = buscaRapida(db, 'ana', HOJE)
    expect(r).toEqual([{ id: a, nome: 'Ana Souza', documento: '***.982.247-**', produtos: ['automovel', 'celular'] }])
    expect(r[0].documento).not.toContain('529')
    for (let i = 0; i < 12; i++) cli(`Ana ${String(i).padStart(2, '0')}`)
    expect(buscaRapida(db, 'ana', HOJE)).toHaveLength(8)
  })
  it('texto vazio devolve nada; achados pelo CPF; Lixeira fora', () => {
    const a = cli('Ana', { documento: '529.982.247-25' })
    expect(buscaRapida(db, '  ', HOJE)).toEqual([])
    expect(buscaRapida(db, '52998224725', HOJE).map((x) => x.id)).toEqual([a])
    moverParaLixeira(db, a, HOJE)
    expect(buscaRapida(db, 'ana', HOJE)).toEqual([])
  })
})

describe('listarSeguradoras', () => {
  it('distintas, sem repetir por acento ou caixa, e só de clientes fora da Lixeira', () => {
    const a = cli('Ana'); const b = cli('Bia')
    ctr(a, '2027-01-01', { seguradora: 'SulAmérica' })
    ctr(a, '2027-01-01', { seguradora: 'sulamerica' })
    ctr(b, '2027-01-01', { seguradora: 'Azul' })
    expect(listarSeguradoras(db)).toEqual(['Azul', 'SulAmérica'])
    moverParaLixeira(db, b, HOJE)
    expect(listarSeguradoras(db)).toEqual(['SulAmérica'])
  })
})

describe('listarCotacoes com filtro', () => {
  let ana: number, bia: number
  beforeEach(() => {
    ana = cli('Ana'); bia = cli('Bia Lima')
    const c1 = criarCotacao(db, { clienteId: ana, produto: 'automovel', origem: 'whatsapp', retornarEm: '2026-12-10' }, HOJE)
    criarCotacao(db, { clienteId: ana, produto: 'celular', origem: 'instagram', retornarEm: HOJE }, HOJE)
    const c3 = criarCotacao(db, { clienteId: bia, produto: 'automovel', origem: 'indicacao', retornarEm: '2026-12-25' }, HOJE)
    mudarEtapa(db, c3.id, 'aguardando')
    db.prepare('INSERT INTO documentos (cliente_id, cotacao_id, tipo, caminho_relativo, nome_original, seguradora, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(ana, c1.id, 'cotacao', 'a/b.pdf', 'b.pdf', 'Porto Seguro', HOJE)
  })
  const lista = (f?: Parameters<typeof listarCotacoes>[2]) => listarCotacoes(db, HOJE, f).map((i) => `${i.clienteId === ana ? 'Ana' : 'Bia'}-${i.produto}`)

  it('sem filtro devolve tudo (como antes)', () => {
    expect(lista()).toHaveLength(3)
    expect(lista({})).toHaveLength(3)
  })
  it('texto (nome do cliente, sem acento)', () => { expect(lista({ texto: 'lima' })).toEqual(['Bia-automovel']) })
  it('etapa, produto e origem', () => {
    expect(lista({ etapa: 'aguardando' })).toEqual(['Bia-automovel'])
    expect(lista({ etapa: 'aberta' })).toHaveLength(3) // nova, enviada e aguardando juntas ("Em aberto")
    expect(lista({ produto: 'celular' })).toEqual(['Ana-celular'])
    expect(lista({ origem: 'indicacao' })).toEqual(['Bia-automovel'])
  })
  it('seguradora pelo PDF da cotação', () => {
    expect(lista({ seguradora: 'porto seguro' })).toEqual(['Ana-automovel'])
    expect(lista({ seguradora: 'Azul' })).toEqual([])
  })
  it('retorno atrasado (antes de hoje) e pendente (hoje ou antes); encerradas nunca contam', () => {
    expect(lista({ retorno: 'atrasado' })).toEqual(['Ana-automovel'])
    expect(lista({ retorno: 'pendente' })).toEqual(['Ana-automovel', 'Ana-celular'])
    const id = listarCotacoes(db, HOJE).find((i) => i.produto === 'automovel' && i.clienteId === ana)!.id
    mudarEtapa(db, id, 'perdida', 'caro')
    expect(lista({ retorno: 'atrasado' })).toEqual([])
    alterarRetorno(db, listarCotacoes(db, HOJE).find((i) => i.produto === 'celular')!.id, '2026-12-19')
    expect(lista({ retorno: 'atrasado' })).toEqual(['Ana-celular'])
  })
  it('cotação de cliente na Lixeira não aparece', () => {
    moverParaLixeira(db, bia, HOJE)
    expect(lista({ texto: 'bia' })).toEqual([])
  })
})

describe('listarRenovaveis com filtro', () => {
  let ana: number, bia: number
  beforeEach(() => {
    ana = cli('Ana'); bia = cli('José Bia')
    ctr(ana, '2026-12-10', { produto: 'automovel', seguradora: 'Porto Seguro' }) // vencido
    ctr(ana, '2027-01-05', { produto: 'celular', seguradora: 'Azul' }) // 16 dias
    ctr(bia, '2027-02-10', { produto: 'automovel', seguradora: 'Azul' }) // 52 dias
  })
  const ids = (f?: Parameters<typeof listarRenovaveis>[3]) => listarRenovaveis(db, HOJE, 60, f).map((i) => `${i.clienteNome}-${i.produto}`)

  it('sem filtro como antes', () => { expect(ids()).toHaveLength(3); expect(ids({})).toHaveLength(3) })
  it('texto, produto, seguradora', () => {
    expect(ids({ texto: 'jose' })).toEqual(['José Bia-automovel'])
    expect(ids({ produto: 'celular' })).toEqual(['Ana-celular'])
    expect(ids({ seguradora: 'AZUL' })).toEqual(['Ana-celular', 'José Bia-automovel'])
  })
  it('faixa de vencimento', () => {
    expect(ids({ faixa: 'vencido' })).toEqual(['Ana-automovel'])
    expect(ids({ faixa: 'ate30' })).toEqual(['Ana-celular'])
    expect(ids({ faixa: 'de31a60' })).toEqual(['José Bia-automovel'])
  })
  it('situação da renovação, inclusive sem_resposta', () => {
    const c = listarRenovaveis(db, HOJE).find((i) => i.produto === 'celular')!
    marcarRenovacao(db, c.contratoId, 'em_negociacao')
    expect(ids({ situacao: 'em_negociacao' })).toEqual(['Ana-celular'])
    expect(ids({ situacao: 'sem_resposta' })).toEqual(['Ana-automovel', 'José Bia-automovel'])
    expect(ids({ faixa: 'vencido', situacao: 'sem_resposta' })).toEqual(['Ana-automovel'])
  })
})

describe('listarSinistros e listarCancelados com filtro', () => {
  let ana: number, bia: number, kA: number, kB: number
  beforeEach(() => {
    ana = cli('Ana'); bia = cli('Bia')
    kA = ctr(ana, '2027-06-01', { produto: 'automovel', seguradora: 'Porto Seguro' }).id
    kB = ctr(bia, '2027-06-01', { produto: 'celular', seguradora: 'Azul' }).id
    abrirSinistro(db, { contratoId: kA, data: '2026-12-01', tipo: 'Colisão', descricao: 'poste' }, HOJE)
    const s = abrirSinistro(db, { contratoId: kB, data: '2026-12-02', tipo: 'Roubo' }, HOJE)
    mudarSituacaoSinistro(db, s.id, 'pago', HOJE)
  })
  const tipos = (f?: Parameters<typeof listarSinistros>[1]) => listarSinistros(db, f).map((i) => i.tipo)

  it('sem filtro como antes', () => { expect(tipos()).toEqual(['Colisão', 'Roubo']) })
  it('texto procura cliente, tipo e descrição', () => {
    expect(tipos({ texto: 'bia' })).toEqual(['Roubo'])
    expect(tipos({ texto: 'colisao' })).toEqual(['Colisão'])
    expect(tipos({ texto: 'POSTE' })).toEqual(['Colisão'])
  })
  it('situação (andamento, encerrados e cada uma), produto e seguradora', () => {
    expect(tipos({ situacao: 'andamento' })).toEqual(['Colisão'])
    expect(tipos({ situacao: 'encerrados' })).toEqual(['Roubo'])
    expect(tipos({ situacao: 'pago' })).toEqual(['Roubo'])
    expect(tipos({ situacao: 'negado' })).toEqual([])
    expect(tipos({ produto: 'celular' })).toEqual(['Roubo'])
    expect(tipos({ seguradora: 'porto seguro' })).toEqual(['Colisão'])
  })
  it('cancelamentos: texto, tipo e produto', () => {
    cancelarContrato(db, kA, '2026-12-10', 'vendeu')
    const kC = ctr(bia, '2026-12-05', { produto: 'viagem' }).id
    marcarRenovacao(db, kC, 'nao_renovou')
    const nomesC = (f?: Parameters<typeof listarCancelados>[1]) => listarCancelados(db, f).map((i) => `${i.clienteNome}-${i.tipo}`)
    expect(nomesC()).toHaveLength(2)
    expect(nomesC({ tipo: 'cancelado' })).toEqual(['Ana-cancelado'])
    expect(nomesC({ tipo: 'nao_renovou' })).toEqual(['Bia-nao_renovou'])
    expect(nomesC({ texto: 'BIA' })).toEqual(['Bia-nao_renovou'])
    expect(nomesC({ produto: 'automovel' })).toEqual(['Ana-cancelado'])
    expect(nomesC({ produto: 'automovel', tipo: 'nao_renovou' })).toEqual([])
  })
})

describe('listarLixeira com filtro', () => {
  it('texto sem acento e sem caixa; vazio lista todos', () => {
    const a = cli('José Ângelo'); const b = cli('Bia'); cli('Carla')
    moverParaLixeira(db, a, HOJE); moverParaLixeira(db, b, HOJE)
    expect(listarLixeira(db, HOJE, { texto: 'angelo' }).map((i) => i.nome)).toEqual(['José Ângelo'])
    expect(listarLixeira(db, HOJE, { texto: '' })).toHaveLength(2)
    expect(listarLixeira(db, HOJE)).toHaveLength(2)
    expect(listarLixeira(db, HOJE, { texto: 'carla' })).toEqual([])
  })
})

