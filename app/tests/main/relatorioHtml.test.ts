// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { cabecalhoPdf, montarHtmlRelatorio, rodapePdf } from '@/main/relatorioHtml'
import type { BlocoRelatorio, RelatorioMensal } from '@/shared/relatorio'

const bloco = (o: Partial<BlocoRelatorio> = {}): BlocoRelatorio => ({
  chave: 'seguro:1', tipo: 'seguro', clienteId: 1, clienteNome: 'Ana Lima', documento: '529.982.247-25', contato: '(11) 98888-7777 · ana@exemplo.com',
  produto: 'automovel', produtoRotulo: 'Automóvel', detalhe: 'Placa ABC-1D23 · Modelo Onix', seguradora: 'Porto',
  vigencia: { inicio: '2026-01-10', fim: '2027-01-10' }, premio: 1500, numeroApolice: '12345', situacao: 'Ativo',
  eventos: [
    { data: '2026-12-03', tipo: 'sinistro_aberto', texto: 'Sinistro aberto: Colisão (ocorrido em 01/12/2026)' },
    { data: '2026-12-10', tipo: 'pdf', texto: 'PDF anexado: apolice.pdf' }
  ], ...o
})
const rel = (o: Partial<RelatorioMensal> = {}): RelatorioMensal => ({
  mes: '2026-12', nomeMes: 'dezembro de 2026', periodo: { inicio: '2026-12-01', fim: '2026-12-21', parcial: true },
  totais: {
    cotacoesAbertas: 4, cotacoesFechadas: 2, cotacoesPerdidas: 1, contratosNovos: 3, renovacoes: 5, renovacoesEmAndamento: 2, naoRenovou: 1,
    cancelamentos: 1, pedidosCancelamento: 2, sinistrosAbertos: 1, sinistrosEncerrados: 1, pdfsAnexados: 9, saude: { entradas: 3, saidas: 1, vidasAtivas: 27 }
  },
  blocos: [bloco(), bloco({ chave: 'seguro:2', produto: 'residencial', produtoRotulo: 'Residencial', detalhe: 'Rua A, 10', seguradora: 'Azul', numeroApolice: '' })],
  vazio: false, ...o
})
const html = (r = rel(), o: { geradoEm?: string; recursos?: { logo?: string; fonteRegular?: string; fonteNegrito?: string } } = {}) =>
  montarHtmlRelatorio(r, { geradoEm: '2026-12-21T15:30', ...o })

describe('HTML do relatório (A4, sem rede)', () => {
  it('cabeçalho: Rassan Seguros, mês, período parcial e quando foi gerado', () => {
    const h = html()
    expect(h).toContain('Rassan Seguros')
    expect(h).toContain('Relatório mensal')
    expect(h).toContain('dezembro de 2026')
    expect(h).toContain('01/12/2026 a 21/12/2026')
    expect(h).toContain('parcial')
    expect(h).toContain('Gerado em 21/12/2026 às 15:30')
  })
  it('mês completo não diz "parcial"', () => {
    const h = html(rel({ periodo: { inicio: '2026-11-01', fim: '2026-11-30', parcial: false }, mes: '2026-11', nomeMes: 'novembro de 2026' }))
    expect(h).toContain('01/11/2026 a 30/11/2026')
    expect(h).not.toContain('parcial')
  })
  it('totais: todos os números do resumo aparecem com seus rótulos', () => {
    const h = html()
    for (const t of ['Abertas no mês', 'Fechadas', 'Perdidas', 'Contratos novos', 'Renovações concluídas', 'Cancelamentos', 'Sinistros abertos',
      'Sinistros encerrados', 'PDFs anexados', 'Entradas de vidas', 'Saídas de vidas', 'Vidas ativas no fim do período']) expect(h).toContain(t)
    expect(h).toMatch(/Vidas ativas no fim do período<\/span><strong[^>]*>27</)
  })
  it('um bloco por cliente + seguro, com os dados do seguro e "O que foi feito" com datas', () => {
    const h = html()
    expect(h.match(/<article class="bloco"/g)).toHaveLength(2)
    expect(h).toContain('Ana Lima')
    expect(h).toContain('529.982.247-25')
    expect(h).toContain('(11) 98888-7777 · ana@exemplo.com')
    expect(h).toContain('Automóvel')
    expect(h).toContain('Placa ABC-1D23 · Modelo Onix')
    expect(h).toContain('Porto')
    expect(h).toContain('10/01/2026 a 10/01/2027')
    expect(h).toMatch(/R\$\s1\.500,00/)
    expect(h).toContain('O que foi feito')
    expect(h).toContain('03/12/2026')
    expect(h).toContain('PDF anexado: apolice.pdf')
    expect(h.indexOf('Automóvel')).toBeLessThan(h.indexOf('Residencial')) // na ordem recebida
  })
  it('bloco de cotação (sem contrato) não inventa vigência nem prêmio', () => {
    const h = html(rel({ blocos: [bloco({ tipo: 'cotacao', vigencia: null, premio: null, seguradora: '', numeroApolice: '', situacao: 'Cotação em aberto — retornar ao cliente em 28/12/2026' })] }))
    expect(h).toContain('Cotação em aberto — retornar ao cliente em 28/12/2026')
    expect(h).not.toContain('Vigência')
    expect(h).not.toContain('Prêmio')
  })
  it('layout de impressão: A4, blocos sem quebrar entre páginas, números de página fora do corpo', () => {
    const h = html()
    expect(h).toMatch(/@page\s*\{[^}]*size:\s*A4/)
    expect(h).toMatch(/\.bloco\s*\{[^}]*break-inside:\s*avoid/)
    expect(h).toMatch(/\.bloco\s*\{[^}]*page-break-inside:\s*avoid/)
    expect(h).toContain('lang="pt-BR"')
    expect(h).toContain('charset="utf-8"')
  })
  it('cabeçalho repetido e número de página vão nos modelos do Electron', () => {
    const c = cabecalhoPdf(rel())
    expect(c).toContain('Rassan Seguros')
    expect(c).toContain('dezembro de 2026')
    expect(c).toContain('parcial')
    expect(c).toMatch(/font-size:\s*\d/) // o modelo precisa de tamanho explícito
    const r = rodapePdf()
    expect(r).toContain('class="pageNumber"')
    expect(r).toContain('class="totalPages"')
  })
  it('mês sem atividade: mensagem amigável, sem blocos', () => {
    const h = html(rel({ blocos: [], vazio: true }))
    expect(h).toContain('Nenhuma atividade registrada neste período.')
    expect(h).not.toContain('<article class="bloco"')
  })
  it('texto vindo do banco é escapado (nome, detalhe, texto de evento)', () => {
    const h = html(rel({ blocos: [bloco({
      clienteNome: '<img src=x onerror=alert(1)> & "Cia"', detalhe: "<script>alert('x')</script>",
      eventos: [{ data: '2026-12-03', tipo: 'pdf', texto: 'PDF anexado: <b>x</b>.pdf' }]
    })] }))
    expect(h).not.toContain('<img src=x')
    expect(h).not.toContain('<script>alert')
    expect(h).not.toContain('<b>x</b>')
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;Cia&quot;')
  })
  it('offline: CSP fechada, nenhum script, nenhum endereço remoto, imagens só como data:', () => {
    const h = html(rel(), { recursos: { logo: 'data:image/png;base64,AAAA', fonteRegular: 'data:font/woff2;base64,BBBB', fonteNegrito: 'data:font/woff2;base64,CCCC' } })
    expect(h).toMatch(/<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"/)
    expect(h).not.toMatch(/<script/i)
    expect(h).not.toMatch(/https?:\/\//i)
    expect(h).not.toMatch(/<link\b/i)
    expect(h).not.toMatch(/@import/i)
    expect(h).toContain('<img class="logo" src="data:image/png;base64,AAAA"')
    expect(h).toContain("url(data:font/woff2;base64,BBBB)")
    expect(h).toContain('Inter')
  })
  it('sem logo, o cabeçalho continua com o nome da corretora em texto', () => {
    const h = html()
    expect(h).not.toContain('<img')
    expect(h).toContain('Rassan Seguros')
  })
  it('cores da marca e fonte Inter', () => {
    const h = html()
    for (const cor of ['#004182', '#A88E71']) expect(h).toContain(cor)
    expect(h).toMatch(/font-family:\s*Inter/)
  })
})
