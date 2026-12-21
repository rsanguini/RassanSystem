// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { criarServicoRelatorios } from '@/main/relatorioServico'
import { criarCliente } from '@/main/repos/clientes'
import { criarContrato } from '@/main/repos/contratos'

let pasta: string
let raiz: string
let db: Db
let aberto: boolean
let agora: string
const imprimir = vi.fn()
const abrir = vi.fn()

function servico(sobre: Partial<Parameters<typeof criarServicoRelatorios>[0]> = {}) {
  return criarServicoRelatorios({
    db: () => db, raiz, exigirAberto: () => { if (!aberto) throw new Error('Entre no programa primeiro.') },
    agora: () => agora, imprimir, abrir, ...sobre
  })
}

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-relsrv-'))
  raiz = join(pasta, 'Relatórios')
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
  aberto = true
  agora = '2026-12-21T15:30'
  imprimir.mockReset().mockResolvedValue(Buffer.from('%PDF-1.7 teste'))
  abrir.mockReset().mockResolvedValue(undefined)
  const c = criarCliente(db, { tipo: 'pessoa', nome: 'Ana Lima', telefone: '(11) 98888-7777' }, '2026-01-01').id
  criarContrato(db, { clienteId: c, produto: 'automovel', seguradora: 'Porto', fim: '2027-01-10' }, '2026-12-05')
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

describe('gerar o PDF', () => {
  it('grava Relatorio_AAAA-MM_<geradoEm>.pdf na pasta Relatórios e devolve só o nome (nunca o caminho)', async () => {
    const r = await servico().gerarPdf('2026-12', '2026-12-21')
    expect(r).toEqual({ nome: 'Relatorio_2026-12_2026-12-21-1530.pdf', mes: '2026-12', parcial: true })
    expect(readFileSync(join(raiz, r.nome), 'latin1')).toBe('%PDF-1.7 teste')
    expect(JSON.stringify(r)).not.toContain(pasta)
  })
  it('manda ao impressor o HTML montado (com o cliente), os modelos de cabeçalho/rodapé e a pasta de trabalho', async () => {
    await servico().gerarPdf('2026-12', '2026-12-21')
    const arg = imprimir.mock.calls[0][0]
    expect(arg.html).toContain('Ana Lima')
    expect(arg.html).toContain('Gerado em 21/12/2026 às 15:30')
    expect(arg.cabecalho).toContain('Rassan Seguros')
    expect(arg.rodape).toContain('pageNumber')
    expect(arg.pasta).toBe(raiz)
  })
  it('nunca sobrescreve: no mesmo minuto o nome ganha -2, -3…', async () => {
    const s = servico()
    const a = await s.gerarPdf('2026-12', '2026-12-21')
    imprimir.mockResolvedValue(Buffer.from('%PDF-1.7 segundo'))
    const b = await s.gerarPdf('2026-12', '2026-12-21')
    const c = await s.gerarPdf('2026-12', '2026-12-21')
    expect([a.nome, b.nome, c.nome]).toEqual([
      'Relatorio_2026-12_2026-12-21-1530.pdf', 'Relatorio_2026-12_2026-12-21-1530-2.pdf', 'Relatorio_2026-12_2026-12-21-1530-3.pdf'
    ])
    expect(readFileSync(join(raiz, a.nome), 'latin1')).toBe('%PDF-1.7 teste')
  })
  it('não apaga um arquivo que já exista com o nome pretendido', async () => {
    const s = servico()
    await s.gerarPdf('2026-12', '2026-12-21') // cria a pasta
    writeFileSync(join(raiz, 'Relatorio_2026-12_2026-12-21-1531.pdf'), 'do usuário')
    agora = '2026-12-21T15:31'
    const r = await s.gerarPdf('2026-12', '2026-12-21')
    expect(r.nome).toBe('Relatorio_2026-12_2026-12-21-1531-2.pdf')
    expect(readFileSync(join(raiz, 'Relatorio_2026-12_2026-12-21-1531.pdf'), 'utf8')).toBe('do usuário')
  })
  it('mês completo não é parcial', async () => {
    expect((await servico().gerarPdf('2026-11', '2026-12-21')).parcial).toBe(false)
  })
  it('recusa mês ou data inválidos sem imprimir nada', async () => {
    const s = servico()
    await expect(s.gerarPdf('2026-13', '2026-12-21')).rejects.toThrow('Mês inválido')
    await expect(s.gerarPdf('2026-12', 'ontem')).rejects.toThrow('Data de hoje inválida')
    await expect(s.gerarPdf('2027-01', '2026-12-21')).rejects.toThrow('ainda não começou')
    await expect(s.gerarPdf({ mes: '2026-12' } as unknown as string, '2026-12-21')).rejects.toThrow('Mês inválido')
    expect(imprimir).not.toHaveBeenCalled()
    expect(existsSync(raiz)).toBe(false)
  })
  it('falha do impressor: mensagem em português, nada gravado', async () => {
    imprimir.mockRejectedValue(new Error('Error: ERR_FAILED (-2) loading file:///C:/Rassan/x'))
    await expect(servico().gerarPdf('2026-12', '2026-12-21')).rejects.toThrow('Não foi possível gerar o PDF.')
    expect(existsSync(raiz) ? readdirSync(raiz) : []).toEqual([])
  })
  it('recusa saída que não é PDF', async () => {
    imprimir.mockResolvedValue(Buffer.from('<html>'))
    await expect(servico().gerarPdf('2026-12', '2026-12-21')).rejects.toThrow('Não foi possível gerar o PDF.')
    expect(existsSync(raiz) ? readdirSync(raiz) : []).toEqual([])
  })
  it('mês vazio também gera (o PDF traz a mensagem amigável)', async () => {
    await servico().gerarPdf('2026-10', '2026-12-21')
    expect(imprimir.mock.calls[0][0].html).toContain('Nenhuma atividade registrada neste período.')
  })
})

describe('prévia', () => {
  it('devolve o relatório montado (mesmos dados do PDF)', async () => {
    const r = await servico().previa('2026-12', '2026-12-21')
    expect(r.blocos.map((b) => b.clienteNome)).toEqual(['Ana Lima'])
    expect(r.periodo.parcial).toBe(true)
  })
})

describe('relatórios gerados: listar e abrir', () => {
  it('lista pelo nome, mês e hora, do mais novo para o mais antigo; ignora o que não é relatório', async () => {
    const s = servico()
    await s.gerarPdf('2026-11', '2026-12-21')
    agora = '2026-12-21T16:05'
    await s.gerarPdf('2026-12', '2026-12-21')
    writeFileSync(join(raiz, 'anotacoes.pdf'), 'x')
    writeFileSync(join(raiz, '.rascunho-1.html'), 'x')
    expect(await s.listar()).toEqual([
      { nome: 'Relatorio_2026-12_2026-12-21-1605.pdf', mes: '2026-12', geradoEm: '2026-12-21T16:05' },
      { nome: 'Relatorio_2026-11_2026-12-21-1530.pdf', mes: '2026-11', geradoEm: '2026-12-21T15:30' }
    ])
  })
  it('pasta ainda não existe: lista vazia', async () => {
    expect(await servico().listar()).toEqual([])
  })
  it('abrir recebe só o nome de um relatório da lista e abre o caminho montado no main', async () => {
    const s = servico()
    const { nome } = await s.gerarPdf('2026-12', '2026-12-21')
    await s.abrir(nome)
    expect(abrir).toHaveBeenCalledWith(join(raiz, nome))
  })
  it.each([
    '../rassan.db', '..\\rassan.db', 'C:\\Windows\\system32\\calc.exe', '/etc/passwd', 'Relatorio_2026-12_2026-12-21-0000.pdf',
    'Relatorio_2026-12_2026-12-21-1530.pdf/../../x', '', 'anotacoes.pdf', 42, null, { nome: 'x' }
  ])('abrir recusa %j (nome que não está na lista de relatórios)', async (nome) => {
    const s = servico()
    await s.gerarPdf('2026-12', '2026-12-21')
    abrir.mockClear()
    await expect(s.abrir(nome as string)).rejects.toThrow('Relatório não encontrado.')
    expect(abrir).not.toHaveBeenCalled()
  })
  it('abrir a pasta cria a pasta se preciso e abre só a pasta Relatórios', async () => {
    await servico().abrirPasta()
    expect(existsSync(raiz)).toBe(true)
    expect(abrir).toHaveBeenCalledWith(raiz)
  })
  it('erro ao abrir vira mensagem em português', async () => {
    const s = servico()
    const { nome } = await s.gerarPdf('2026-12', '2026-12-21')
    abrir.mockRejectedValue(new Error('x'))
    await expect(s.abrir(nome)).rejects.toThrow()
  })
})

describe('antes de entrar no programa tudo é recusado', () => {
  it('prévia, gerar, listar, abrir e abrir pasta falham sem tocar em banco, pasta ou impressor', async () => {
    aberto = false
    const s = servico()
    for (const f of [() => s.previa('2026-12', '2026-12-21'), () => s.gerarPdf('2026-12', '2026-12-21'), () => s.listar(), () => s.abrir('x.pdf'), () => s.abrirPasta()]) {
      await expect(f()).rejects.toThrow('Entre no programa primeiro.')
    }
    expect(imprimir).not.toHaveBeenCalled()
    expect(abrir).not.toHaveBeenCalled()
    expect(existsSync(raiz)).toBe(false)
  })
})
