// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listarAtencao } from '@/main/repos/atencao'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { criarCliente } from '@/main/repos/clientes'
import { cancelarContrato, criarContrato } from '@/main/repos/contratos'
import { criarCotacao, mudarEtapa } from '@/main/repos/cotacoes'
import { moverParaLixeira } from '@/main/repos/lixeira'
import { marcarRenovacao, renovar } from '@/main/repos/renovacoes'
import { abrirSinistro, mudarSituacaoSinistro } from '@/main/repos/sinistros'
import type { NovoContrato } from '@/shared/tipos'

let pasta: string
let db: Db
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-aten-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const cli = (nome: string) => criarCliente(db, { tipo: 'pessoa', nome, telefone: '11 98888-7777' }, HOJE).id
const ctr = (clienteId: number, fim: string, extra: Partial<NovoContrato> = {}) =>
  criarContrato(db, { clienteId, produto: 'automovel', seguradora: 'Porto', fim, ...extra }, HOJE)
const secao = (id: string, hoje = HOJE) => listarAtencao(db, hoje).find((s) => s.id === id)
const nomes = (id: string, hoje = HOJE) => secao(id, hoje)?.itens.map((i) => i.clienteNome)

describe('listarAtencao', () => {
  it('banco vazio: nenhuma seção', () => {
    expect(listarAtencao(db, HOJE)).toEqual([])
  })

  it('seções vazias não aparecem e a ordem é: sinistros, vencidos, 30 dias, cotações, 31 a 60, saúde', () => {
    const a = cli('Ana')
    const k = ctr(a, '2026-12-01') // vencido
    ctr(a, '2027-01-05', { produto: 'celular' }) // 16 dias
    ctr(a, '2027-02-10', { produto: 'viagem' }) // 52 dias
    ctr(a, '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2025-02-01' } }) // aniversário em 43 dias
    criarCotacao(db, { clienteId: a, produto: 'residencial', origem: 'whatsapp', retornarEm: HOJE }, HOJE)
    abrirSinistro(db, { contratoId: k.id, data: '2026-12-10', tipo: 'Colisão' }, HOJE)
    expect(listarAtencao(db, HOJE).map((s) => s.id)).toEqual(['sinistros', 'vencidos', 'ate30', 'cotacoes', 'de31a60', 'saude'])
    const so = cli('Bia')
    ctr(so, '2027-01-02')
    expect(listarAtencao(db, HOJE).map((s) => s.id)).toContain('ate30')
  })

  it('sinistros em andamento: só aberto/em análise, o mais antigo primeiro, cliente da Lixeira fora', () => {
    const a = cli('Ana'); const b = cli('Bia'); const c = cli('Caio'); const d = cli('Dora')
    const ka = ctr(a, '2027-12-01'); const kb = ctr(b, '2027-12-01'); const kc = ctr(c, '2027-12-01'); const kd = ctr(d, '2027-12-01')
    abrirSinistro(db, { contratoId: ka.id, data: '2026-12-10', tipo: 'Roubo' }, HOJE)
    const sb = abrirSinistro(db, { contratoId: kb.id, data: '2026-11-01', tipo: 'Colisão' }, HOJE)
    mudarSituacaoSinistro(db, sb.id, 'em_analise', HOJE)
    const sc = abrirSinistro(db, { contratoId: kc.id, data: '2026-10-01', tipo: 'Granizo' }, HOJE)
    mudarSituacaoSinistro(db, sc.id, 'pago', HOJE)
    abrirSinistro(db, { contratoId: kd.id, data: '2026-09-01', tipo: 'Furto' }, HOJE)
    moverParaLixeira(db, d, HOJE)
    expect(nomes('sinistros')).toEqual(['Bia', 'Ana'])
    const item = secao('sinistros')!.itens[0]
    expect(item).toMatchObject({ clienteId: b, produto: 'automovel', data: '2026-11-01' })
    expect(item.motivo).toContain('Colisão')
    expect(item.motivo).toContain('Em análise')
  })

  it('vencidos sem resposta: o mais atrasado primeiro; só sem contato/aguardando cliente; renovados e cancelados fora', () => {
    const a = cli('Ana'); const b = cli('Bia'); const c = cli('Caio'); const d = cli('Dora'); const e = cli('Eva')
    ctr(a, '2026-12-15')
    ctr(b, '2026-11-20')
    marcarRenovacao(db, ctr(c, '2026-12-01').id, 'em_negociacao') // respondeu
    marcarRenovacao(db, ctr(d, '2026-12-02').id, 'aguardando_cliente') // sem resposta ainda
    const ke = ctr(e, '2026-12-03'); cancelarContrato(db, ke.id, '2026-12-04', 'x')
    const kf = ctr(a, '2026-12-05', { produto: 'celular' })
    renovar(db, kf.id, { inicio: '2026-12-05', fim: '2027-12-05' }, HOJE)
    expect(nomes('vencidos')).toEqual(['Bia', 'Dora', 'Ana'])
    expect(secao('vencidos')!.itens[0].motivo).toContain('vencido há 30 dias')
    expect(secao('vencidos')!.itens[0].faixa).toBe('vencido')
  })

  it('30 dias: do mais próximo ao mais distante; hoje e 30 entram, 31 vai para a outra faixa; concluídos fora', () => {
    const a = cli('Ana'); const b = cli('Bia'); const c = cli('Caio'); const d = cli('Dora'); const e = cli('Eva')
    ctr(a, '2027-01-19') // 30
    ctr(b, HOJE) // 0
    ctr(c, '2027-01-20') // 31
    marcarRenovacao(db, ctr(d, '2026-12-25').id, 'nao_renovou')
    ctr(e, '2026-12-25')
    expect(nomes('ate30')).toEqual(['Bia', 'Eva', 'Ana'])
    expect(secao('ate30')!.itens[0].faixa).toBe('ate30')
    expect(nomes('de31a60')).toEqual(['Caio'])
  })

  it('31 a 60: limites 31 e 60 entram, 61 não', () => {
    ctr(cli('Ana'), '2027-01-20') // 31
    ctr(cli('Bia'), '2027-02-18') // 60
    ctr(cli('Caio'), '2027-02-19') // 61
    expect(nomes('de31a60')).toEqual(['Ana', 'Bia'])
  })

  it('cotações para retornar: abertas com retorno hoje ou antes, mais atrasada primeiro', () => {
    const a = cli('Ana'); const b = cli('Bia'); const c = cli('Caio'); const d = cli('Dora')
    criarCotacao(db, { clienteId: a, produto: 'automovel', origem: 'whatsapp', retornarEm: HOJE }, HOJE)
    criarCotacao(db, { clienteId: b, produto: 'celular', origem: 'whatsapp', retornarEm: '2026-12-10' }, HOJE)
    criarCotacao(db, { clienteId: c, produto: 'viagem', origem: 'whatsapp', retornarEm: '2026-12-21' }, HOJE)
    const q = criarCotacao(db, { clienteId: d, produto: 'vida', origem: 'whatsapp', retornarEm: '2026-12-01' }, HOJE)
    mudarEtapa(db, q.id, 'perdida', 'caro')
    expect(nomes('cotacoes')).toEqual(['Bia', 'Ana'])
    const [primeiro, segundo] = secao('cotacoes')!.itens
    expect(primeiro).toMatchObject({ produto: 'celular', data: '2026-12-10' })
    expect(primeiro.motivo).toContain('atrasado há 10 dias')
    expect(segundo.motivo).toContain('hoje')
  })

  it('plano de saúde: aniversário nos próximos 60 dias com virada de ano; só ativos; mais próximo primeiro', () => {
    const a = cli('Ana'); const b = cli('Bia'); const c = cli('Caio'); const d = cli('Dora')
    ctr(a, '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2023-01-10' } }) // 21 dias, vira o ano
    ctr(b, '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2025-12-20' } }) // hoje
    ctr(c, '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2025-02-19' } }) // 61 dias: fora
    const kd = ctr(d, '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2025-02-01' } })
    cancelarContrato(db, kd.id, '2026-12-10', 'x')
    expect(nomes('saude')).toEqual(['Bia', 'Ana'])
    expect(secao('saude')!.itens[1]).toMatchObject({ data: '2027-01-10', produto: 'convenios_saude' })
    expect(secao('saude')!.itens[1].motivo).toContain('em 21 dias')
  })

  it('plano de saúde: aniversário em 29/02 cai em 28/02 nos anos comuns', () => {
    ctr(cli('Ana'), '2030-01-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2024-02-29' } })
    const s = secao('saude', '2027-01-10')!
    expect(s.itens[0].data).toBe('2027-02-28')
    expect(secao('saude', '2028-01-10')!.itens[0].data).toBe('2028-02-29')
  })

  it('plano de saúde sem data de aniversário ou com valor estranho é ignorado', () => {
    // o formulário exige a data; dados antigos ou importados podem não ter (ou ter lixo no lugar)
    const a = ctr(cli('Ana'), '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2025-12-25' } })
    const b = ctr(cli('Bia'), '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2025-12-25' } })
    const c = ctr(cli('Caio'), '2027-12-01', { produto: 'convenios_saude', camposProduto: { aniversario: '2025-12-25' } })
    db.prepare(`UPDATE contratos SET campos_produto = '{}' WHERE id = ?`).run(a.id)
    db.prepare(`UPDATE contratos SET campos_produto = '{"aniversario":"lixo"}' WHERE id = ?`).run(b.id)
    db.prepare(`UPDATE contratos SET campos_produto = 'nao e json' WHERE id = ?`).run(c.id)
    expect(secao('saude')).toBeUndefined()
  })

  it('no máximo 5 por seção, total é o verdadeiro e a ordem vale antes do corte', () => {
    for (let i = 0; i < 8; i++) ctr(cli(`Cliente ${i}`), `2027-01-${String(10 + i).padStart(2, '0')}`) // 21 a 28 dias
    const s = secao('ate30')!
    expect(s.total).toBe(8)
    expect(s.itens).toHaveLength(5)
    expect(s.itens.map((i) => i.data)).toEqual(['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'])
  })

  it('o corte de 5 vale para todas as seções (sinistros e cotações também)', () => {
    for (let i = 0; i < 7; i++) {
      const c = cli(`C${i}`)
      abrirSinistro(db, { contratoId: ctr(c, '2028-01-01').id, data: `2026-11-0${i + 1}`, tipo: 'Roubo' }, HOJE)
      criarCotacao(db, { clienteId: c, produto: 'vida', origem: 'whatsapp', retornarEm: `2026-12-0${i + 1}` }, HOJE)
    }
    expect(secao('sinistros')).toMatchObject({ total: 7 })
    expect(secao('sinistros')!.itens).toHaveLength(5)
    expect(secao('cotacoes')).toMatchObject({ total: 7 })
    expect(secao('cotacoes')!.itens).toHaveLength(5)
  })

  it('cliente na Lixeira não aparece em nenhuma seção', () => {
    const a = cli('Ana')
    const k = ctr(a, '2026-12-01'); ctr(a, '2027-01-05', { produto: 'celular' })
    criarCotacao(db, { clienteId: a, produto: 'vida', origem: 'whatsapp', retornarEm: HOJE }, HOJE)
    abrirSinistro(db, { contratoId: k.id, data: '2026-12-10', tipo: 'Roubo' }, HOJE)
    moverParaLixeira(db, a, HOJE)
    expect(listarAtencao(db, HOJE)).toEqual([])
  })

  it('usa o hoje recebido, não o relógio', () => {
    ctr(cli('Ana'), '2027-01-05')
    expect(secao('ate30', '2026-12-20')).toBeDefined()
    expect(secao('ate30', '2026-11-01')).toBeUndefined()
    expect(secao('vencidos', '2027-03-01')?.itens).toHaveLength(1)
  })
})
