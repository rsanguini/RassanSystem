import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { formatarPremio } from '@/shared/campos'
import { dataBR } from '@/shared/data'
import { TIPOS_PLANO_SAUDE } from '@/shared/produtos'
import type { ItemMovimentoSaude, ItemPlanoSaude, MovimentoSaude, OrdemPlanosSaude, ResumoPlanosSaude } from '@/shared/tipos'
import { BarraFiltros, ChipFiltro, SemResultados } from '../componentes/BarraFiltros'
import { Botao } from '../componentes/Botao'
import { COR_FAIXA } from '../faixas'
import { filtroSaude, PADRAO_SAUDE, useFiltros } from '../filtros'
import { useHoje } from '../useHoje'
import { linkCliente } from './Sinistros'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
/** AAAA-MM → "dezembro de 2026" (só texto, sem Date: nada de fuso) */
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`
/** soma meses a AAAA-MM, cruzando o ano */
export function somarMes(mes: string, delta: number): string {
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + delta
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`
}

const ROTULO_TIPO = Object.fromEntries(TIPOS_PLANO_SAUDE.map((t) => [t.valor, t.rotulo])) as Record<string, string>
const FAIXAS = [
  { valor: 'ate30', rotulo: 'Até 30 dias' },
  { valor: 'de31a60', rotulo: '31 a 60 dias' },
  { valor: 'ate60', rotulo: 'Próximos 60 dias' }
]
const ORDENS: { id: OrdemPlanosSaude; rotulo: string }[] = [
  { id: 'aniversario', rotulo: 'aniversário' }, { id: 'vidas', rotulo: 'vidas' }, { id: 'nome', rotulo: 'nome' }
]
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const emDias = (d: number) => (d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`)
const celula: CSSProperties = { padding: '10px 14px', verticalAlign: 'middle' }
const cabecalho: CSSProperties = { padding: '12px 14px', fontWeight: 700 }

function Cartao({ titulo, valor, detalhe, aoClicar, rotulo, destaque }: {
  titulo: string; valor: ReactNode; detalhe?: string; aoClicar?: () => void; rotulo?: string; destaque?: boolean
}) {
  const estilo: CSSProperties = {
    flex: '1 1 180px', minHeight: 104, boxSizing: 'border-box', textAlign: 'left', fontFamily: 'inherit', color: '#1B2733',
    background: '#fff', border: '1px solid #E5DFD6', borderTop: `4px solid ${destaque ? '#A88E71' : '#004182'}`, borderRadius: 14, padding: '14px 16px',
    display: 'flex', flexDirection: 'column', gap: 4
  }
  const conteudo = (
    <>
      <span style={{ fontSize: 15, fontWeight: 600, color: '#5B6672' }}>{titulo}</span>
      <strong style={{ fontSize: 26, fontWeight: 800, color: '#004182', letterSpacing: '-0.01em' }}>{valor}</strong>
      {detalhe && <span style={{ fontSize: 15, color: '#5B6672' }}>{detalhe}</span>}
    </>
  )
  return aoClicar
    ? <button type="button" aria-label={rotulo} onClick={aoClicar} style={{ ...estilo, cursor: 'pointer' }}>{conteudo}</button>
    : <div style={estilo}>{conteudo}</div>
}

function SeloAniversario({ item }: { item: ItemPlanoSaude }) {
  if (item.diasAniversario === null) return null
  const cor = item.faixaAniversario ? COR_FAIXA[item.faixaAniversario] : null
  return (
    <span
      data-faixa={item.faixaAniversario ?? 'nenhuma'}
      style={{
        fontSize: 15, fontWeight: cor ? 700 : 500, padding: cor ? '3px 10px' : 0, borderRadius: 12, whiteSpace: 'nowrap',
        background: cor?.fundo ?? 'transparent', color: cor?.texto ?? '#5B6672'
      }}
    >
      {emDias(item.diasAniversario)}
    </span>
  )
}

export interface PlanosSaudeProps {
  /** abre a ficha do cliente, destacando o contrato */
  aoAbrirCliente?: (clienteId: number, contratoId: number) => void
}

/**
 * Planos de saúde (convênios médicos): aniversário e reajuste, vidas ativas, valores e entradas/saídas por mês.
 * Totais, filtros e ordem são calculados no main; esta tela só mostra.
 */
export function PlanosSaude({ aoAbrirCliente }: PlanosSaudeProps) {
  const hoje = useHoje()
  const [aba, setAba] = useState<'planos' | 'movimento'>('planos')
  const [f, mudar, limpar] = useFiltros('saude', PADRAO_SAUDE)
  const [itens, setItens] = useState<ItemPlanoSaude[] | null>(null)
  const [resumo, setResumo] = useState<ResumoPlanosSaude | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)

  useEffect(() => {
    let ativo = true
    window.api.resumoSaude(hoje).then((r) => ativo && setResumo(r)).catch(() => undefined)
    return () => { ativo = false }
  }, [hoje])

  useEffect(() => {
    const meu = ++pedido.current
    window.api
      .listarPlanosSaude({ ...filtroSaude(f), ordem: f.ordem }, hoje)
      .then((r) => { if (meu === pedido.current) { setItens(r); setErro('') } })
      .catch(() => { if (meu === pedido.current) setErro('Não foi possível carregar os planos de saúde.') })
  }, [f, hoje])
  useEffect(() => () => { pedido.current++ }, [])

  const ativos = Object.keys(filtroSaude(f)).length
  const abaEstilo = (sel: boolean): CSSProperties => ({
    minHeight: 48, padding: '0 22px', fontSize: 16, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', background: 'none',
    border: 0, borderBottom: `3px solid ${sel ? '#A88E71' : 'transparent'}`, color: sel ? '#004182' : '#5B6672'
  })

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5, fontSize: 16 }}>
        Convênios médicos: reajuste no aniversário do contrato, vidas ativas, mensalidades e quem entrou ou saiu.
      </p>

      <div role="region" aria-label="Resumo dos planos de saúde" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Cartao titulo="Contratos de saúde" valor={resumo ? resumo.contratos : '…'} />
        <Cartao titulo="Vidas ativas" valor={resumo ? resumo.vidasAtivas : '…'} />
        <Cartao titulo="Mensalidade total" valor={resumo ? formatarPremio(resumo.mensalidadeTotal) : '…'} detalhe="soma dos planos ativos" />
        <Cartao
          titulo="Aniversários nos próximos 60 dias" valor={resumo ? resumo.aniversarios60 : '…'} detalhe="reajuste: avisar o cliente" destaque
          rotulo={`Aniversários nos próximos 60 dias: ${resumo?.aniversarios60 ?? ''}. Ver na lista`}
          aoClicar={() => { setAba('planos'); mudar({ faixa: 'ate60' }) }}
        />
        <Cartao
          titulo={resumo ? `Entradas e saídas em ${nomeMes(resumo.mes)}` : 'Entradas e saídas do mês'}
          valor={resumo ? <span>+{resumo.entradasMes} <span style={{ color: '#A4261C' }}>−{resumo.saidasMes}</span></span> : '…'}
          detalhe="vidas que entraram e saíram"
          rotulo={resumo ? `Entradas e saídas em ${nomeMes(resumo.mes)}: +${resumo.entradasMes} −${resumo.saidasMes}. Ver movimento` : 'Entradas e saídas do mês'}
          aoClicar={() => setAba('movimento')}
        />
      </div>

      <div role="tablist" aria-label="Planos de saúde" style={{ display: 'flex', gap: 4, borderBottom: '1px solid #E5DFD6' }}>
        <button type="button" role="tab" id="aba-planos" aria-controls="painel-planos" aria-selected={aba === 'planos'} onClick={() => setAba('planos')} style={abaEstilo(aba === 'planos')}>Planos</button>
        <button type="button" role="tab" id="aba-movimento" aria-controls="painel-movimento" aria-selected={aba === 'movimento'} onClick={() => setAba('movimento')} style={abaEstilo(aba === 'movimento')}>Entradas e saídas</button>
      </div>

      {aba === 'planos' ? (
        <div role="tabpanel" id="painel-planos" aria-labelledby="aba-planos" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <BarraFiltros
            rotuloBusca="Buscar plano de saúde"
            placeholder="Cliente, empresa ou operadora"
            texto={f.texto}
            aoMudarTexto={(texto) => mudar({ texto })}
            seletores={[
              { id: 'operadora', rotulo: 'Operadora', valor: f.operadora, todos: 'Todas', opcoes: (resumo?.operadoras ?? []).map((o) => ({ valor: o, rotulo: o })), aoMudar: (operadora) => mudar({ operadora }) },
              { id: 'tipo', rotulo: 'Tipo', valor: f.tipo, opcoes: TIPOS_PLANO_SAUDE, aoMudar: (v) => mudar({ tipo: v as typeof f.tipo }) },
              { id: 'faixa', rotulo: 'Aniversário', valor: f.faixa, todos: 'Qualquer data', opcoes: FAIXAS, aoMudar: (v) => mudar({ faixa: v as typeof f.faixa }) }
            ]}
            ativos={ativos}
            aoLimpar={limpar}
            total={itens && !erro ? itens.length : null}
          >
            <ChipFiltro ativo={f.empresariais} onClick={() => mudar({ empresariais: !f.empresariais })}>Só empresariais</ChipFiltro>
            <ChipFiltro ativo={f.comVidas} onClick={() => mudar({ comVidas: !f.comVidas })}>Com vidas ativas</ChipFiltro>
            <span role="group" aria-label="Ordenar" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginLeft: 'auto', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: '#5B6672' }}>Ordenar:</span>
              {ORDENS.map((o) => (
                <ChipFiltro key={o.id} ativo={f.ordem === o.id} aria-label={`Ordenar por ${o.rotulo}`} onClick={() => mudar({ ordem: o.id })}>
                  {o.rotulo[0].toUpperCase() + o.rotulo.slice(1)}
                </ChipFiltro>
              ))}
            </span>
          </BarraFiltros>
          {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
          {itens && itens.length === 0 && !erro && (
            <SemResultados
              texto={f.texto} ativos={ativos} aoLimpar={limpar}
              vazio="Nenhum plano de saúde cadastrado. Cadastre um contrato de “Convênios médicos e saúde” na ficha do cliente."
            />
          )}
          {itens && itens.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 12, fontSize: 16 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: '#5B6672', fontSize: 15 }}>
                    <th scope="col" style={cabecalho}>Cliente / Empresa</th>
                    <th scope="col" style={cabecalho}>Operadora</th>
                    <th scope="col" style={cabecalho}>Tipo</th>
                    <th scope="col" style={{ ...cabecalho, textAlign: 'right' }}>Vidas</th>
                    <th scope="col" style={{ ...cabecalho, textAlign: 'right' }}>Mensalidade</th>
                    <th scope="col" style={cabecalho}>Aniversário (reajuste)</th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((i) => (
                    <tr key={i.contratoId} style={{ borderTop: '1px solid #E5DFD6' }}>
                      <td style={celula}>
                        <button
                          type="button"
                          aria-label={`Abrir ficha de ${i.clienteNome}: ${i.operadora}`}
                          onClick={() => aoAbrirCliente?.(i.clienteId, i.contratoId)}
                          style={{ ...linkCliente, textAlign: 'left', textDecoration: 'none' }}
                        >
                          {i.clienteNome}
                        </button>
                        {i.situacao === 'cancelado' && <span style={{ marginLeft: 8, fontSize: 15, color: '#A4261C', fontWeight: 600 }}>Cancelado</span>}
                      </td>
                      <td style={celula}>{i.operadora}</td>
                      <td style={celula}>{i.tipoPlano ? ROTULO_TIPO[i.tipoPlano] : '—'}</td>
                      <td style={{ ...celula, textAlign: 'right' }}>
                        <strong style={{ fontSize: 17 }}>{i.vidasAtivas}</strong>
                        {i.vidasAtivas > 0 && (
                          <div style={{ fontSize: 15, color: '#5B6672', whiteSpace: 'nowrap' }}>
                            {plural(i.titulares, 'titular', 'titulares')} · {plural(i.dependentes, 'dependente', 'dependentes')}
                          </div>
                        )}
                      </td>
                      <td style={{ ...celula, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {i.mensalidade != null ? <strong>{formatarPremio(i.mensalidade)}</strong> : '—'}
                        {i.origemMensalidade === 'premio' && <div style={{ fontSize: 15, color: '#5B6672' }}>prêmio do contrato</div>}
                        {i.origemMensalidade === 'vidas' && i.vidasSemValor > 0 && (
                          <div style={{ fontSize: 15, color: '#7A4B00' }}>{plural(i.vidasSemValor, 'vida', 'vidas')} sem valor</div>
                        )}
                      </td>
                      <td style={celula}>
                        {i.proximoAniversario ? (
                          <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>{dataBR(i.proximoAniversario)}</span>
                            <SeloAniversario item={i} />
                          </span>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div role="tabpanel" id="painel-movimento" aria-labelledby="aba-movimento">
          <Movimento hoje={hoje} aoAbrirCliente={aoAbrirCliente} />
        </div>
      )}
    </section>
  )
}

function Movimento({ hoje, aoAbrirCliente }: { hoje: string; aoAbrirCliente?: (clienteId: number, contratoId: number) => void }) {
  const [mes, setMes] = useState(hoje.slice(0, 7))
  const [dados, setDados] = useState<MovimentoSaude | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)

  useEffect(() => {
    const meu = ++pedido.current
    window.api
      .movimentoSaude(mes, hoje)
      .then((r) => { if (meu === pedido.current) { setDados(r); setErro('') } })
      .catch(() => { if (meu === pedido.current) setErro('Não foi possível carregar o movimento do mês.') })
  }, [mes, hoje])
  useEffect(() => () => { pedido.current++ }, [])

  const atual = dados && dados.mes === mes ? dados : null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: 16 }}>
        <Botao variante="secundario" aria-label="Mês anterior" onClick={() => setMes((m) => somarMes(m, -1))}>‹ Anterior</Botao>
        <h3 aria-live="polite" style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#004182', minWidth: 220, textAlign: 'center' }}>
          {nomeMes(mes)[0].toUpperCase() + nomeMes(mes).slice(1)}
        </h3>
        <Botao variante="secundario" aria-label="Próximo mês" onClick={() => setMes((m) => somarMes(m, 1))}>Próximo ›</Botao>
        {mes !== hoje.slice(0, 7) && <Botao variante="secundario" onClick={() => setMes(hoje.slice(0, 7))}>Mês atual</Botao>}
        {atual && (
          <span data-testid="totais-movimento" style={{ marginLeft: 'auto', fontSize: 16, fontWeight: 700, color: '#1B2733' }}>
            {plural(atual.entradas.length, 'entrada', 'entradas')} · {plural(atual.saidas.length, 'saída', 'saídas')} · variação{' '}
            <span style={{ color: atual.variacao < 0 ? '#A4261C' : '#1E6B3A' }}>
              {atual.variacao > 0 ? '+' : atual.variacao < 0 ? '−' : ''}{plural(Math.abs(atual.variacao), 'vida', 'vidas')}
            </span>
          </span>
        )}
      </div>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {atual && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 18 }}>
          <ListaMovimento titulo="Entradas" itens={atual.entradas} vazio="Ninguém entrou neste mês." aoAbrirCliente={aoAbrirCliente} />
          <ListaMovimento titulo="Saídas" itens={atual.saidas} vazio="Ninguém saiu neste mês." aoAbrirCliente={aoAbrirCliente} />
        </div>
      )}
    </div>
  )
}

function ListaMovimento({ titulo, itens, vazio, aoAbrirCliente }: {
  titulo: string; itens: ItemMovimentoSaude[]; vazio: string; aoAbrirCliente?: (clienteId: number, contratoId: number) => void
}) {
  const id = `mov-${titulo}`
  return (
    <div style={{ background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h4 id={id} style={{ margin: 0, fontSize: 18, color: titulo === 'Saídas' ? '#A4261C' : '#1E6B3A' }}>{titulo} ({itens.length})</h4>
      {itens.length === 0 ? (
        <p style={{ margin: 0, color: '#5B6672' }}>{vazio}</p>
      ) : (
        <table aria-label={titulo} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#5B6672' }}>
              <th scope="col" style={{ padding: '6px 8px' }}>Data</th>
              <th scope="col" style={{ padding: '6px 8px' }}>Beneficiário</th>
              <th scope="col" style={{ padding: '6px 8px' }}>Vínculo</th>
              <th scope="col" style={{ padding: '6px 8px' }}>Cliente / Empresa</th>
              <th scope="col" style={{ padding: '6px 8px' }}>Operadora</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((m) => (
              <tr key={`${m.tipo}-${m.beneficiarioId}`} style={{ borderTop: '1px solid #E5DFD6' }}>
                <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{dataBR(m.data)}</td>
                <td style={{ padding: '6px 8px', fontWeight: 600 }}>{m.nome}</td>
                <td style={{ padding: '6px 8px' }}>{m.parentesco ? m.parentesco[0].toUpperCase() + m.parentesco.slice(1) : '—'}</td>
                <td style={{ padding: '6px 8px' }}>
                  {aoAbrirCliente ? (
                    <button type="button" aria-label={`Abrir ficha de ${m.clienteNome}`} onClick={() => aoAbrirCliente(m.clienteId, m.contratoId)} style={{ ...linkCliente, fontSize: 15, textAlign: 'left' }}>
                      {m.clienteNome}
                    </button>
                  ) : m.clienteNome}
                </td>
                <td style={{ padding: '6px 8px' }}>{m.operadora}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
