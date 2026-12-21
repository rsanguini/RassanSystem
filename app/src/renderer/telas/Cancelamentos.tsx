import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import { PRODUTOS, type ItemCancelado } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { limparErro } from '../componentes/FormContrato'
import { BarraFiltros, SemResultados } from '../componentes/BarraFiltros'
import { filtroCancelamentos, ouNada, PADRAO_CANCELAMENTOS, useFiltros } from '../filtros'
import { linkCliente } from './Sinistros'

const rotuloProduto = (id: string) => PRODUTOS.find((p) => p.id === id)?.rotulo ?? id
const celula: CSSProperties = { padding: '12px 10px', verticalAlign: 'middle', fontSize: 15 }
const cabecalho: CSSProperties = { ...celula, textAlign: 'left', color: '#5B6672', fontWeight: 700 }

/** Selos com texto: "Cancelado" (vermelho) e "Não renovou" (dourado escuro). */
const SELO = {
  cancelado: { texto: 'Cancelado', fundo: '#FBE4E1', cor: '#A4261C' },
  nao_renovou: { texto: 'Não renovou', fundo: '#FCEFD3', cor: '#7A4B00' }
} as const

export interface CancelamentosProps {
  /** abre a ficha do cliente (o nome vira botão quando existe) */
  aoAbrirCliente?: (clienteId: number) => void
}

export function Cancelamentos({ aoAbrirCliente }: CancelamentosProps) {
  const [itens, setItens] = useState<ItemCancelado[] | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)
  const [f, alterar, limpar] = useFiltros('cancelamentos', PADRAO_CANCELAMENTOS)
  const ativos = Object.keys(filtroCancelamentos(f)).length

  function carregar() {
    const meu = ++pedido.current
    window.api
      .listarCancelados(...(ouNada(filtroCancelamentos(f)) ? [filtroCancelamentos(f)] : []))
      .then((r) => { if (meu === pedido.current) setItens(r) })
      .catch(() => { if (meu === pedido.current) setErro('Não foi possível carregar os cancelamentos.') })
  }
  useEffect(carregar, [f.texto, f.tipo, f.produto])
  useEffect(() => () => { pedido.current++ }, [])

  /** Reativar é fácil de desfazer (cancelar de novo), então não pede confirmação. */
  async function voltar(it: ItemCancelado) {
    setErro('')
    try {
      if (it.tipo === 'cancelado') await window.api.reativarContrato(it.contratoId)
      else await window.api.marcarRenovacao(it.contratoId, 'sem_contato')
    } catch (e) {
      setErro(limparErro(e, it.tipo === 'cancelado' ? 'Não foi possível reativar o contrato.' : 'Não foi possível voltar para a renovação.'))
      return
    }
    carregar()
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5 }}>
        Seguros cancelados no meio da vigência e os que não foram renovados. Nada é apagado: o contrato continua no histórico e pode ser reativado.
      </p>
      <BarraFiltros
        rotuloBusca="Buscar em cancelamentos"
        placeholder="Nome do cliente"
        texto={f.texto}
        aoMudarTexto={(texto) => alterar({ texto })}
        seletores={[
          { id: 'tipo', rotulo: 'Tipo', valor: f.tipo, opcoes: [{ valor: 'cancelado', rotulo: 'Cancelado' }, { valor: 'nao_renovou', rotulo: 'Não renovou' }], aoMudar: (v) => alterar({ tipo: v as typeof f.tipo }) },
          { id: 'produto', rotulo: 'Produto', valor: f.produto, opcoes: PRODUTOS.map((p) => ({ valor: p.id, rotulo: p.rotulo })), aoMudar: (v) => alterar({ produto: v as typeof f.produto }) }
        ]}
        ativos={ativos}
        aoLimpar={limpar}
        total={itens && !erro ? itens.length : null}
      />
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {itens && itens.length === 0 && !erro && (
        <SemResultados texto={f.texto} ativos={ativos} aoLimpar={limpar} vazio="Nenhum cancelamento ou seguro sem renovar." />
      )}
      {itens && itens.length > 0 && (
        <div style={{ background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '8px 8px 4px', overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th scope="col" style={cabecalho}>Cliente</th>
                <th scope="col" style={cabecalho}>Seguro ou plano</th>
                <th scope="col" style={cabecalho}>Situação</th>
                <th scope="col" style={cabecalho}>Data</th>
                <th scope="col" style={cabecalho}>Motivo</th>
                <th scope="col" style={cabecalho}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>Ação</span></th>
              </tr>
            </thead>
            <tbody>
              {itens.map((it) => {
                const selo = SELO[it.tipo]
                const produto = rotuloProduto(it.produto)
                return (
                  <tr key={it.contratoId} style={{ borderTop: '1px solid #E5DFD6' }}>
                    <td style={{ ...celula, fontWeight: 600 }}>
                      {aoAbrirCliente ? (
                        <button type="button" aria-label={`Abrir ficha de ${it.clienteNome}`} onClick={() => aoAbrirCliente(it.clienteId)} style={linkCliente}>{it.clienteNome}</button>
                      ) : it.clienteNome}
                    </td>
                    <td style={celula}>{produto} · {it.seguradora}</td>
                    <td style={celula}>
                      <span style={{ background: selo.fundo, color: selo.cor, borderRadius: 999, padding: '2px 10px', fontWeight: 600 }}>{selo.texto}</span>
                    </td>
                    <td style={{ ...celula, whiteSpace: 'nowrap' }}>{dataBR(it.data)}</td>
                    <td style={celula}>{it.motivo ?? '—'}</td>
                    <td style={celula}>
                      {it.tipo === 'cancelado' ? (
                        <Botao variante="secundario" aria-label={`Reativar ${produto} de ${it.clienteNome}`} onClick={() => void voltar(it)}>Reativar</Botao>
                      ) : (
                        <Botao variante="secundario" aria-label={`Voltar para renovação: ${produto} de ${it.clienteNome}`} onClick={() => void voltar(it)}>Voltar para renovação</Botao>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
