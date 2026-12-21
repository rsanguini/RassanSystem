import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { formatarPremio } from '@/shared/campos'
import { dataBR } from '@/shared/data'
import { cartoesTotais, nomeMes, somarMes, textoPeriodo, type ItemRelatorioGerado, type RelatorioMensal, type ResultadoGerarRelatorio } from '@/shared/relatorio'
import { Botao } from '../componentes/Botao'
import { useHoje } from '../useHoje'

const maiuscula = (t: string) => t[0].toUpperCase() + t.slice(1)
const quando = (iso: string) => `${dataBR(iso.slice(0, 10))} às ${iso.slice(11, 16)}`
const caixa: CSSProperties = { background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '16px 18px' }

/**
 * Relatório mensal: escolhe o mês, vê o conteúdo na tela (o mesmo do PDF) e gera o PDF na pasta Relatórios.
 * O programa nunca manda caminhos: só mês, "hoje" e o nome de um relatório que a própria lista devolveu.
 */
export function Relatorios() {
  const hoje = useHoje()
  const mesAtual = hoje.slice(0, 7)
  const [mes, setMes] = useState(mesAtual)
  const [rel, setRel] = useState<RelatorioMensal | null>(null)
  const [erro, setErro] = useState('')
  const [gerando, setGerando] = useState(false)
  const [gerado, setGerado] = useState<ResultadoGerarRelatorio | null>(null)
  const [lista, setLista] = useState<ItemRelatorioGerado[]>([])
  const [aviso, setAviso] = useState('')
  const pedido = useRef(0)

  const carregarLista = () => window.api.listarRelatorios().then(setLista).catch(() => undefined)
  useEffect(() => { void carregarLista() }, [])
  useEffect(() => {
    const meu = ++pedido.current
    setRel(null)
    window.api.previaRelatorio(mes, hoje)
      .then((r) => { if (meu === pedido.current) { setRel(r); setErro('') } })
      .catch(() => { if (meu === pedido.current) setErro('Não foi possível montar o relatório.') })
  }, [mes, hoje])
  useEffect(() => () => { pedido.current++ }, [])

  async function gerar() {
    setGerando(true); setErro(''); setGerado(null); setAviso('')
    try {
      setGerado(await window.api.gerarRelatorioPdf(mes, hoje))
      void carregarLista()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar o PDF.')
    } finally { setGerando(false) }
  }
  const tentar = async (f: () => Promise<void>) => { setAviso(''); try { await f() } catch (e) { setAviso(e instanceof Error ? e.message : 'Não foi possível abrir.') } }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5, fontSize: 16 }}>
        O que foi feito no mês, um bloco por cliente e seguro. Confira aqui e gere o PDF para guardar ou imprimir.
      </p>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Botao variante="secundario" aria-label="Mês anterior" onClick={() => setMes((m) => somarMes(m, -1))}>‹ Anterior</Botao>
        <strong style={{ fontSize: 20, color: '#004182', minWidth: 190, textAlign: 'center' }}>{maiuscula(nomeMes(mes))}</strong>
        <Botao variante="secundario" aria-label="Próximo mês" disabled={mes >= mesAtual} onClick={() => setMes((m) => somarMes(m, 1))}>Próximo ›</Botao>
        {mes !== mesAtual && <Botao variante="secundario" onClick={() => setMes(mesAtual)}>Mês atual</Botao>}
        <Botao style={{ marginLeft: 'auto', minHeight: 48 }} disabled={gerando || !rel} onClick={() => void gerar()}>
          {gerando ? 'Gerando…' : 'Gerar relatório em PDF'}
        </Botao>
      </div>

      {erro && <div role="alert" style={{ color: '#A4261C', fontSize: 16, fontWeight: 600 }}>{erro}</div>}
      {aviso && <div role="alert" style={{ color: '#A4261C', fontSize: 16, fontWeight: 600 }}>{aviso}</div>}

      {gerado && (
        <div role="status" style={{ background: '#E6F4EA', border: '1px solid #1E7B34', color: '#14532D', borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, flex: '1 1 260px' }}>Relatório gerado: <strong style={{ wordBreak: 'break-all' }}>{gerado.nome}</strong></span>
          <Botao variante="secundario" onClick={() => void tentar(() => window.api.abrirRelatorio(gerado.nome))}>Abrir PDF</Botao>
          <Botao variante="secundario" onClick={() => void tentar(() => window.api.abrirPastaRelatorios())}>Abrir pasta</Botao>
        </div>
      )}

      {!rel ? (!erro && <p style={{ fontSize: 16, color: '#5B6672' }}>Montando o relatório…</p>) : (
        <div aria-label="Prévia do relatório" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={caixa}>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#004182' }}>Rassan Seguros — Relatório mensal, {rel.nomeMes}</div>
            <div style={{ fontSize: 16, color: '#5B6672', marginTop: 4 }}>
              Período: {textoPeriodo(rel.periodo)}
              {rel.periodo.parcial && <span style={{ marginLeft: 10, padding: '2px 10px', borderRadius: 12, background: '#F3EBDD', color: '#6B5636', fontWeight: 700 }}>parcial</span>}
            </div>
          </div>
          <div role="region" aria-label="Resumo do período" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {cartoesTotais(rel.totais).map((g) => (
              <div key={g.grupo} style={{ ...caixa, flex: '1 1 220px', borderTop: '4px solid #004182' }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#004182', marginBottom: 6 }}>{g.grupo}</div>
                {g.itens.map((i) => (
                  <div key={i.rotulo} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 15, padding: '2px 0' }}>
                    <span>{i.rotulo}</span><strong style={{ color: '#004182' }}>{i.valor}</strong>
                  </div>
                ))}
              </div>
            ))}
          </div>
          {rel.vazio ? (
            <div style={{ ...caixa, borderStyle: 'dashed', borderColor: '#A88E71', textAlign: 'center', fontSize: 16, color: '#5B6672' }}>
              Nenhuma atividade registrada neste período.
            </div>
          ) : rel.blocos.map((b) => (
            <article key={b.chave} aria-label={`${b.clienteNome} — ${b.produtoRotulo}`} style={{ ...caixa, borderLeft: '5px solid #004182' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                <strong style={{ fontSize: 18, color: '#004182' }}>{b.clienteNome}</strong>
                {b.documento && <span style={{ fontSize: 15, color: '#5B6672' }}>{b.documento}</span>}
              </div>
              {b.contato && <div style={{ fontSize: 15, color: '#5B6672' }}>{b.contato}</div>}
              <div style={{ margin: '8px 0', padding: '8px 10px', background: '#F6F4F0', borderRadius: 8, fontSize: 15, lineHeight: 1.6 }}>
                <div><strong>{b.produtoRotulo}</strong>{b.detalhe ? ` — ${b.detalhe}` : ''}</div>
                {b.seguradora && <div>Seguradora: {b.seguradora}</div>}
                {b.vigencia && <div>Vigência: {b.vigencia.inicio ? `${dataBR(b.vigencia.inicio)} a ${dataBR(b.vigencia.fim)}` : `até ${dataBR(b.vigencia.fim)}`}</div>}
                {b.premio !== null && <div>Prêmio: {formatarPremio(b.premio)}</div>}
                {b.situacao && <div>Situação: {b.situacao}</div>}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#A88E71', textTransform: 'uppercase' }}>O que foi feito</div>
              <ul style={{ margin: '4px 0 0', padding: 0, listStyle: 'none' }}>
                {b.eventos.map((e, i) => (
                  <li key={i} style={{ display: 'flex', gap: 12, fontSize: 15, padding: '3px 0', borderTop: i ? '1px dotted #E5DFD6' : 0 }}>
                    <strong style={{ flex: '0 0 92px' }}>{dataBR(e.data)}</strong><span>{e.texto}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}

      <div style={caixa}>
        <h2 style={{ margin: '0 0 8px', fontSize: 18, color: '#004182' }}>Relatórios já gerados</h2>
        {lista.length === 0 ? <p style={{ margin: 0, fontSize: 16, color: '#5B6672' }}>Nenhum relatório gerado ainda.</p> : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {lista.map((r) => (
              <li key={r.nome} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 300px', fontSize: 15 }}>
                  <strong style={{ wordBreak: 'break-all' }}>{r.nome}</strong>
                  <span style={{ color: '#5B6672' }}> — {maiuscula(nomeMes(r.mes))}, gerado em {quando(r.geradoEm)}</span>
                </span>
                <Botao variante="secundario" aria-label={`Abrir ${r.nome}`} onClick={() => void tentar(() => window.api.abrirRelatorio(r.nome))}>Abrir</Botao>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
