import { formatarPremio } from '@/shared/campos'
import { dataBR } from '@/shared/data'
import { cartoesTotais, textoPeriodo, type BlocoRelatorio, type RelatorioMensal } from '@/shared/relatorio'

/** Imagem e fontes embutidas como data: (o PDF é montado sem rede e sem arquivos de fora). */
export interface RecursosRelatorio {
  logo?: string
  fonteRegular?: string
  fonteNegrito?: string
}

const AZUL = '#004182'
const BEGE = '#A88E71'

const esc = (t: string | number | null | undefined) =>
  String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** AAAA-MM-DDTHH:MM → "21/12/2026 às 15:30" */
const quando = (iso: string) => `${dataBR(iso.slice(0, 10))} às ${iso.slice(11, 16)}`

const css = (r: RecursosRelatorio) => `
${r.fonteRegular ? `@font-face { font-family: Inter; font-weight: 400; src: url(${r.fonteRegular}) format('woff2'); }` : ''}
${r.fonteNegrito ? `@font-face { font-family: Inter; font-weight: 700; src: url(${r.fonteNegrito}) format('woff2'); }` : ''}
@page { size: A4; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: Inter, 'Segoe UI', Arial, sans-serif; font-size: 11pt; line-height: 1.4; color: #1B2733; background: #fff; }
.topo { display: flex; align-items: center; gap: 16px; padding-bottom: 12px; border-bottom: 3px solid ${BEGE}; }
.logo { height: 46px; width: auto; }
.marca { font-size: 20pt; font-weight: 700; color: ${AZUL}; }
.titulo { flex: 1; }
.titulo h1 { margin: 0; font-size: 17pt; color: ${AZUL}; }
.titulo p { margin: 2px 0 0; color: #5B6672; font-size: 10.5pt; }
.selo { display: inline-block; padding: 1px 10px; border-radius: 10px; background: #F3EBDD; color: #6B5636; font-weight: 700; font-size: 10pt; }
.gerado { text-align: right; color: #5B6672; font-size: 9.5pt; }
h2 { margin: 18px 0 8px; font-size: 13pt; color: ${AZUL}; }
.resumo { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; break-inside: avoid; page-break-inside: avoid; }
.grupo { border: 1px solid #E5DFD6; border-top: 3px solid ${AZUL}; border-radius: 8px; padding: 6px 10px; }
.grupo h3 { margin: 0 0 4px; font-size: 10.5pt; color: ${AZUL}; }
.linha { display: flex; justify-content: space-between; gap: 8px; font-size: 10pt; padding: 1px 0; }
.linha strong { color: ${AZUL}; }
.bloco { border: 1px solid #D9D2C7; border-left: 5px solid ${AZUL}; border-radius: 8px; padding: 10px 12px; margin: 0 0 10px; break-inside: avoid; page-break-inside: avoid; }
.bloco header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; }
.bloco h3 { margin: 0; font-size: 12.5pt; color: ${AZUL}; }
.doc, .contato { color: #5B6672; font-size: 10pt; }
.seguro { margin: 4px 0 6px; padding: 5px 8px; background: #F6F4F0; border-radius: 6px; font-size: 10pt; }
.seguro strong { color: ${AZUL}; }
.seguro span { white-space: nowrap; margin-right: 12px; display: inline-block; }
.bloco h4 { margin: 6px 0 3px; font-size: 10.5pt; color: ${BEGE}; text-transform: uppercase; letter-spacing: 0.04em; }
.eventos { list-style: none; margin: 0; padding: 0; }
.eventos li { display: flex; gap: 10px; font-size: 10.5pt; padding: 2px 0; border-top: 1px dotted #E5DFD6; }
.eventos li:first-child { border-top: 0; }
.data { flex: 0 0 74px; font-weight: 700; color: #1B2733; }
.vazio { padding: 18px; border: 1px dashed ${BEGE}; border-radius: 8px; color: #5B6672; text-align: center; }
`

function blocoHtml(b: BlocoRelatorio): string {
  const partes: string[] = []
  const campo = (rotulo: string, valor: string) => valor && partes.push(`<span>${esc(rotulo)}: <strong>${esc(valor)}</strong></span>`)
  campo('Seguro', `${b.produtoRotulo}${b.detalhe ? ` — ${b.detalhe}` : ''}`)
  campo('Seguradora', b.seguradora)
  if (b.vigencia) campo('Vigência', b.vigencia.inicio ? `${dataBR(b.vigencia.inicio)} a ${dataBR(b.vigencia.fim)}` : `até ${dataBR(b.vigencia.fim)}`)
  if (b.premio !== null) campo('Prêmio', formatarPremio(b.premio))
  campo('Apólice', b.numeroApolice)
  campo('Situação', b.situacao)
  return `<article class="bloco">
<header><h3>${esc(b.clienteNome)}</h3>${b.documento ? `<span class="doc">${esc(b.documento)}</span>` : ''}</header>
${b.contato ? `<div class="contato">${esc(b.contato)}</div>` : ''}
<div class="seguro">${partes.join(' ')}</div>
<h4>O que foi feito</h4>
<ul class="eventos">${b.eventos.map((e) => `<li><span class="data">${dataBR(e.data)}</span><span>${esc(e.texto)}</span></li>`).join('')}</ul>
</article>`
}

/**
 * Página única (A4) do relatório. Sem script, sem link, sem rede: CSP fechada, só data: para imagem e fonte.
 * O cabeçalho de cada página e o número da página vêm dos modelos `cabecalhoPdf` e `rodapePdf` (impressão do Electron).
 */
export function montarHtmlRelatorio(r: RelatorioMensal, o: { geradoEm: string; recursos?: RecursosRelatorio }): string {
  const rec = o.recursos ?? {}
  const grupos = cartoesTotais(r.totais)
    .map((g) => `<div class="grupo"><h3>${esc(g.grupo)}</h3>${g.itens.map((i) => `<div class="linha"><span>${esc(i.rotulo)}</span><strong>${i.valor}</strong></div>`).join('')}</div>`)
    .join('')
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<title>Relatório mensal — ${esc(r.nomeMes)}</title>
<style>${css(rec)}</style>
</head>
<body>
<section class="topo">
${rec.logo ? `<img class="logo" src="${esc(rec.logo)}" alt="Rassan">` : ''}
<div class="titulo"><span class="marca">Rassan Seguros</span><h1>Relatório mensal — ${esc(r.nomeMes)}</h1>
<p>Período: ${textoPeriodo(r.periodo)}${r.periodo.parcial ? ' <span class="selo">parcial</span>' : ''}</p></div>
<div class="gerado">Gerado em ${quando(o.geradoEm)}</div>
</section>
<h2>Resumo do período</h2>
<section class="resumo">${grupos}</section>
<h2>O que foi feito, por cliente e seguro</h2>
${r.vazio ? '<div class="vazio">Nenhuma atividade registrada neste período.</div>' : r.blocos.map(blocoHtml).join('\n')}
</body>
</html>
`
}

/** Cabeçalho repetido em todas as páginas (modelo de impressão do Electron: precisa de tamanho de fonte explícito). */
export function cabecalhoPdf(r: RelatorioMensal): string {
  return `<div style="width:100%;font-size:9px;font-family:Arial,sans-serif;color:${AZUL};padding:0 40px;display:flex;justify-content:space-between;">
<span><b>Rassan Seguros</b> — Relatório mensal</span><span>${esc(r.nomeMes)} (${textoPeriodo(r.periodo)}${r.periodo.parcial ? ', parcial' : ''})</span></div>`
}

/** Rodapé com "página X de Y". */
export function rodapePdf(): string {
  return `<div style="width:100%;font-size:9px;font-family:Arial,sans-serif;color:#5B6672;text-align:center;">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>`
}
