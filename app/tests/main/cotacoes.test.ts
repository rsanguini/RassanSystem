// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anexarPdf } from '@/main/arquivos'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { criarCliente } from '@/main/repos/clientes'
import { listarContratos, obterContrato } from '@/main/repos/contratos'
import {
  alterarRetorno, criarCotacao, fecharCotacao, listarCotacoes, listarDocumentosCotacao, mudarEtapa, ValidacaoCotacao
} from '@/main/repos/cotacoes'
import { inserirDocumento, listarDocumentos } from '@/main/repos/documentos'
import { moverParaLixeira } from '@/main/repos/lixeira'
import { contarCotacoesParaRetornar } from '@/main/repos/renovacoes'
import type { NovoContrato } from '@/shared/tipos'

let pasta: string
let raiz: string
let db: Db
let clienteId: number
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-cot-'))
  raiz = join(pasta, 'Clientes')
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
  clienteId = criarCliente(db, { tipo: 'pessoa', nome: 'Maria', telefone: '11 98888-7777' }, HOJE).id
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const cot = (extra: Record<string, unknown> = {}, cid = clienteId, hoje = HOJE) =>
  criarCotacao(db, { clienteId: cid, produto: 'automovel', origem: 'whatsapp', ...extra } as never, hoje)
const contratoDe = (extra: Partial<NovoContrato> = {}): NovoContrato => ({
  clienteId, produto: 'automovel', seguradora: 'Porto', fim: '2027-12-20', camposProduto: { placa: 'ABC1D23' }, ...extra
})
const erro = (f: () => unknown) => { try { f() } catch (e) { return e as Error } return undefined }
const pdf = (nome: string) => {
  mkdirSync(join(pasta, 'origem'), { recursive: true })
  const c = join(pasta, 'origem', nome)
  writeFileSync(c, Buffer.from('%PDF-1.4\ncorpo'))
  return c
}

describe('criarCotacao', () => {
  it('nasce "enviada" (nunca "nova": a cotação já foi mandada ao cliente), com retornar_em = hoje + 3 dias por padrão', () => {
    const c = cot()
    expect(c).toMatchObject({ clienteId, produto: 'automovel', origem: 'whatsapp', etapa: 'enviada', retornarEm: '2026-12-23', motivoPerda: null, contratoId: null, criadoEm: HOJE })
  })

  it('o padrão de 3 dias cruza mês, ano e fevereiro bissexto', () => {
    expect(cot({}, clienteId, '2026-12-30').retornarEm).toBe('2027-01-02')
    expect(cot({}, clienteId, '2028-02-27').retornarEm).toBe('2028-03-01')
    expect(cot({}, clienteId, '2027-02-27').retornarEm).toBe('2027-03-02')
  })

  it('aceita retornarEm informado e recusa data inválida', () => {
    expect(cot({ retornarEm: '2027-01-10' }).retornarEm).toBe('2027-01-10')
    expect(erro(() => cot({ retornarEm: '2027-02-30' }))).toBeInstanceOf(ValidacaoCotacao)
  })

  it('recusa produto e origem fora da lista, cliente inexistente e cliente na Lixeira', () => {
    expect(erro(() => cot({ produto: 'foguete' }))).toBeInstanceOf(ValidacaoCotacao)
    expect(erro(() => cot({ origem: 'telefone' }))).toBeInstanceOf(ValidacaoCotacao)
    expect(erro(() => cot({}, 9999))).toBeInstanceOf(ValidacaoCotacao)
    const z = criarCliente(db, { tipo: 'pessoa', nome: 'Zé', telefone: '11 98888-7771' }, HOJE).id
    moverParaLixeira(db, z, HOJE)
    expect(erro(() => cot({}, z))?.message).toMatch(/Lixeira/)
  })
})

describe('mudarEtapa', () => {
  it('avança entre nova, enviada e aguardando em qualquer ordem', () => {
    const c = cot()
    mudarEtapa(db, c.id, 'aguardando')
    mudarEtapa(db, c.id, 'enviada')
    mudarEtapa(db, c.id, 'nova')
    expect(listarCotacoes(db, HOJE)[0].etapa).toBe('nova')
  })

  it('perdida sem motivo (ou só espaços) é recusada e nada muda', () => {
    const c = cot()
    for (const m of [undefined, '', '   ']) {
      expect(erro(() => mudarEtapa(db, c.id, 'perdida', m))?.message).toBe('Informe o motivo da perda.')
    }
    expect(listarCotacoes(db, HOJE)[0]).toMatchObject({ etapa: 'enviada', motivoPerda: null })
  })

  it('perdida com motivo guarda o motivo sem espaços nas pontas', () => {
    const c = cot()
    mudarEtapa(db, c.id, 'perdida', '  Fechou com outro corretor  ')
    expect(listarCotacoes(db, HOJE)[0]).toMatchObject({ etapa: 'perdida', motivoPerda: 'Fechou com outro corretor' })
  })

  it('"fechada" não se define por mudarEtapa; etapa inexistente e cotação inexistente são recusadas', () => {
    const c = cot()
    expect(erro(() => mudarEtapa(db, c.id, 'fechada'))).toBeInstanceOf(ValidacaoCotacao)
    expect(erro(() => mudarEtapa(db, c.id, 'xis' as never))).toBeInstanceOf(ValidacaoCotacao)
    expect(erro(() => mudarEtapa(db, 9999, 'enviada'))).toBeInstanceOf(ValidacaoCotacao)
    expect(listarCotacoes(db, HOJE)[0].etapa).toBe('enviada')
  })

  it('perdida e fechada são finais: não voltam nem avançam', () => {
    const p = cot()
    mudarEtapa(db, p.id, 'perdida', 'Preço')
    expect(erro(() => mudarEtapa(db, p.id, 'nova'))?.message).toMatch(/encerrada/)
    const f = cot()
    fecharCotacao(db, f.id, contratoDe(), HOJE)
    expect(erro(() => mudarEtapa(db, f.id, 'enviada'))?.message).toMatch(/encerrada/)
    expect(erro(() => mudarEtapa(db, f.id, 'perdida', 'x'))?.message).toMatch(/encerrada/)
  })
})

describe('cliente na Lixeira', () => {
  it('mudarEtapa e alterarRetorno recusam cotação de cliente na Lixeira', () => {
    const c = cot()
    moverParaLixeira(db, clienteId, HOJE)
    expect(erro(() => mudarEtapa(db, c.id, 'enviada'))?.message).toMatch(/Lixeira/)
    expect(erro(() => mudarEtapa(db, c.id, 'perdida', 'x'))?.message).toMatch(/Lixeira/)
    expect(erro(() => alterarRetorno(db, c.id, '2027-01-15'))?.message).toMatch(/Lixeira/)
  })
})

describe('alterarRetorno', () => {
  it('muda a data de uma cotação aberta, recusa data inválida e cotação encerrada', () => {
    const c = cot()
    alterarRetorno(db, c.id, '2027-01-15')
    expect(listarCotacoes(db, HOJE)[0].retornarEm).toBe('2027-01-15')
    expect(erro(() => alterarRetorno(db, c.id, '15/01/2027'))).toBeInstanceOf(ValidacaoCotacao)
    mudarEtapa(db, c.id, 'perdida', 'x')
    expect(erro(() => alterarRetorno(db, c.id, '2027-02-01'))).toBeInstanceOf(ValidacaoCotacao)
  })
})

describe('fecharCotacao', () => {
  it('cria o contrato com cliente e produto da cotação, fecha e liga os documentos sem mexer nos arquivos', async () => {
    const c = cot()
    const d = await anexarPdf(db, raiz, { clienteId, cotacaoId: c.id, origem: pdf('c.pdf'), tipo: 'cotacao', data: '2026-12-19', seguradora: 'Porto' })
    const antes = d.caminhoRelativo
    const arquivo = join(raiz, ...antes.split('/'))
    expect(existsSync(arquivo)).toBe(true)

    const ct = fecharCotacao(db, c.id, contratoDe(), HOJE)
    expect(ct).toMatchObject({ clienteId, produto: 'automovel', seguradora: 'Porto' })
    expect(obterContrato(db, ct.id)).toEqual(ct)
    const item = listarCotacoes(db, HOJE)[0]
    expect(item).toMatchObject({ etapa: 'fechada', contratoId: ct.id })
    // documentos aparecem no contrato; nada foi copiado ou movido
    const docs = listarDocumentos(db, clienteId)
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ id: d.id, contratoId: ct.id, cotacaoId: c.id, caminhoRelativo: antes })
    expect(existsSync(arquivo)).toBe(true)
    expect(listarDocumentosCotacao(db, c.id).map((x) => x.id)).toEqual([d.id])
  })

  it('recusa cotação já encerrada, cliente ou produto diferentes, e contrato inválido (sem deixar nada)', () => {
    const outro = criarCliente(db, { tipo: 'pessoa', nome: 'Outro', telefone: '11 98888-7772' }, HOJE).id
    const c = cot()
    expect(erro(() => fecharCotacao(db, c.id, contratoDe({ clienteId: outro }), HOJE))).toBeInstanceOf(ValidacaoCotacao)
    expect(erro(() => fecharCotacao(db, c.id, contratoDe({ produto: 'celular', camposProduto: {} }), HOJE))).toBeInstanceOf(ValidacaoCotacao)
    expect(erro(() => fecharCotacao(db, c.id, contratoDe({ seguradora: '' }), HOJE))?.message).toBe('Informe a seguradora.')
    expect(erro(() => fecharCotacao(db, 9999, contratoDe(), HOJE))).toBeInstanceOf(ValidacaoCotacao)
    expect(listarContratos(db, clienteId, HOJE)).toHaveLength(0)
    expect(listarContratos(db, outro, HOJE)).toHaveLength(0)
    expect(listarCotacoes(db, HOJE)[0].etapa).toBe('enviada')
    mudarEtapa(db, c.id, 'perdida', 'x')
    expect(erro(() => fecharCotacao(db, c.id, contratoDe(), HOJE))).toBeInstanceOf(ValidacaoCotacao)
    expect(listarContratos(db, clienteId, HOJE)).toHaveLength(0)
  })

  it('não fecha duas vezes (segundo contrato não é criado)', () => {
    const c = cot()
    fecharCotacao(db, c.id, contratoDe(), HOJE)
    expect(erro(() => fecharCotacao(db, c.id, contratoDe(), HOJE))).toBeInstanceOf(ValidacaoCotacao)
    expect(listarContratos(db, clienteId, HOJE)).toHaveLength(1)
  })

  it('cliente na Lixeira: não fecha', () => {
    const c = cot()
    moverParaLixeira(db, clienteId, HOJE)
    expect(erro(() => fecharCotacao(db, c.id, contratoDe(), HOJE))?.message).toMatch(/Lixeira/)
  })

  it('falha depois de inserir o contrato desfaz tudo: cotação aberta, sem contrato, documentos intactos', () => {
    const c = cot()
    const d = inserirDocumento(db, {
      clienteId, contratoId: null, tipo: 'cotacao', caminhoRelativo: 'Maria/Cotações/a.pdf', nomeOriginal: 'a.pdf',
      data: HOJE, seguradora: null, criadoEm: HOJE, cotacaoId: c.id
    })
    db.exec(`CREATE TRIGGER falha BEFORE UPDATE OF etapa ON cotacoes BEGIN SELECT RAISE(ABORT, 'falha forçada'); END`)
    expect(erro(() => fecharCotacao(db, c.id, contratoDe(), HOJE))?.message).toMatch(/falha forçada/)
    db.exec('DROP TRIGGER falha')
    expect((db.prepare('SELECT COUNT(*) AS n FROM contratos').get() as { n: number }).n).toBe(0)
    expect(listarCotacoes(db, HOJE)[0]).toMatchObject({ etapa: 'enviada', contratoId: null })
    expect(listarDocumentos(db, clienteId)[0]).toMatchObject({ id: d.id, contratoId: null })
  })
})

describe('listarCotacoes', () => {
  it('traz nome do cliente e flag atrasada (só abertas com retornarEm antes de hoje)', () => {
    const atras = cot({ retornarEm: '2026-12-19' })
    const hojeC = cot({ retornarEm: HOJE })
    const perd = cot({ retornarEm: '2026-12-01' })
    mudarEtapa(db, perd.id, 'perdida', 'x')
    const m = new Map(listarCotacoes(db, HOJE).map((i) => [i.id, i]))
    expect(m.get(atras.id)).toMatchObject({ clienteNome: 'Maria', atrasada: true })
    expect(m.get(hojeC.id)!.atrasada).toBe(false)
    expect(m.get(perd.id)!.atrasada).toBe(false)
  })

  it('ordena abertas e encerradas, cada grupo com a sua regra, mesmo intercaladas', () => {
    const ins = (etapa: string, retorno: string | null, criado: string) =>
      Number(db.prepare('INSERT INTO cotacoes (cliente_id, produto, origem, etapa, retornar_em, motivo_perda, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(clienteId, 'automovel', 'whatsapp', etapa, retorno, etapa === 'perdida' ? 'x' : null, criado).lastInsertRowid)
    // ordem de inserção propositalmente fora da ordem esperada, abertas e encerradas misturadas
    const D = ins('nova', '2027-01-02', '2026-12-05')
    const C = ins('perdida', '2026-12-30', '2026-12-03')
    const B = ins('enviada', '2027-01-02', '2026-12-02')
    const N = ins('aguardando', null, '2026-12-04')
    const A = ins('nova', '2027-01-01', '2026-12-01')
    const F = ins('fechada', null, '2026-12-06')
    const E = ins('nova', '2027-01-02', '2026-12-02') // mesmo retorno e criação de B: desempata pelo id
    const G = ins('perdida', null, '2026-12-06') // mesma criação de F: id maior primeiro
    const lista = listarCotacoes(db, HOJE)
    const abertas = lista.filter((i) => ['nova', 'enviada', 'aguardando'].includes(i.etapa)).map((i) => i.id)
    const encerradas = lista.filter((i) => i.etapa === 'fechada' || i.etapa === 'perdida').map((i) => i.id)
    expect(abertas).toEqual([A, B, E, D, N])
    expect(encerradas).toEqual([G, F, C])
  })

  it('exclui clientes na Lixeira', () => {
    const z = criarCliente(db, { tipo: 'pessoa', nome: 'Zé', telefone: '11 98888-7771' }, HOJE).id
    cot({}, z)
    cot()
    moverParaLixeira(db, z, HOJE)
    expect(listarCotacoes(db, HOJE).map((i) => i.clienteNome)).toEqual(['Maria'])
  })
})

describe('anexarPdf com cotacaoId', () => {
  it('vai para a subpasta "Cotações" do cliente, com cotacao_id e sem contrato_id', async () => {
    const c = cot()
    const d = await anexarPdf(db, raiz, { clienteId, cotacaoId: c.id, origem: pdf('x.pdf'), tipo: 'cotacao', data: '2026-12-19', seguradora: 'Porto Seguro' })
    expect(d.caminhoRelativo).toBe('Maria/Cotações/2026-12-19_Cotacao_PortoSeguro.pdf')
    expect(d).toMatchObject({ contratoId: null, cotacaoId: c.id })
    expect(existsSync(join(raiz, 'Maria', 'Cotações', '2026-12-19_Cotacao_PortoSeguro.pdf'))).toBe(true)
    expect(listarDocumentosCotacao(db, c.id)).toHaveLength(1)
  })

  it('recusa cotação de outro cliente, cotação inexistente e cotacaoId junto com contratoId', async () => {
    const outro = criarCliente(db, { tipo: 'pessoa', nome: 'Outro', telefone: '11 98888-7772' }, HOJE).id
    const c = cot()
    const base = { origem: pdf('y.pdf'), tipo: 'cotacao' as const, data: HOJE, seguradora: 'P' }
    await expect(anexarPdf(db, raiz, { ...base, clienteId: outro, cotacaoId: c.id })).rejects.toThrow(/Cotação não encontrada/)
    await expect(anexarPdf(db, raiz, { ...base, clienteId, cotacaoId: 9999 })).rejects.toThrow(/Cotação não encontrada/)
    await expect(anexarPdf(db, raiz, { ...base, clienteId, cotacaoId: c.id, contratoId: 1 })).rejects.toThrow()
    expect(listarDocumentos(db, clienteId)).toHaveLength(0)
  })
})

describe('anexarPdf em cotação encerrada', () => {
  it('só anexa enquanto a cotação está aberta', async () => {
    const base = () => ({ clienteId, origem: pdf('z.pdf'), tipo: 'cotacao' as const, data: HOJE, seguradora: 'P' })
    const perdida = cot()
    mudarEtapa(db, perdida.id, 'perdida', 'x')
    const fechada = cot()
    fecharCotacao(db, fechada.id, contratoDe(), HOJE)
    await expect(anexarPdf(db, raiz, { ...base(), cotacaoId: perdida.id })).rejects.toThrow('Esta cotação já foi encerrada.')
    await expect(anexarPdf(db, raiz, { ...base(), cotacaoId: fechada.id })).rejects.toThrow('Esta cotação já foi encerrada.')
    expect(listarDocumentos(db, clienteId)).toHaveLength(0)
    const aberta = cot()
    mudarEtapa(db, aberta.id, 'aguardando')
    await expect(anexarPdf(db, raiz, { ...base(), cotacaoId: aberta.id })).resolves.toMatchObject({ cotacaoId: aberta.id })
  })
})

describe('contarCotacoesParaRetornar', () => {
  it('conta abertas com retornar_em <= hoje (hoje conta, amanhã não), fora da Lixeira e das encerradas', () => {
    cot({ retornarEm: '2026-12-19' })
    cot({ retornarEm: HOJE })
    cot({ retornarEm: '2026-12-21' })
    const p = cot({ retornarEm: '2026-12-01' })
    mudarEtapa(db, p.id, 'perdida', 'x')
    const z = criarCliente(db, { tipo: 'pessoa', nome: 'Zé', telefone: '11 98888-7771' }, HOJE).id
    cot({ retornarEm: '2026-12-01' }, z)
    moverParaLixeira(db, z, HOJE)
    expect(contarCotacoesParaRetornar(db, HOJE)).toBe(2)
    expect(contarCotacoesParaRetornar(db, '2026-12-21')).toBe(3)
  })
})
