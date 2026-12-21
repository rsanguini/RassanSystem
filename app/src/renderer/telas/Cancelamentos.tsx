import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import { PRODUTOS, type ItemCancelado, type ItemPedidoCancelamento } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'
import { RegistrarCancelamento } from '../componentes/RegistrarCancelamento'
import { useHoje } from '../useHoje'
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
  /** abre já com o painel "Registrar cancelamento" (atalho do Início) */
  registrarAberto?: boolean
}

type Acao = { tipo: 'confirmar' | 'desistir'; item: ItemPedidoCancelamento }

export function Cancelamentos({ aoAbrirCliente, registrarAberto = false }: CancelamentosProps) {
  const hoje = useHoje()
  const [itens, setItens] = useState<ItemCancelado[] | null>(null)
  const [pedidos, setPedidos] = useState<ItemPedidoCancelamento[] | null>(null)
  const [registrando, setRegistrando] = useState(registrarAberto)
  const [acao, setAcao] = useState<Acao | null>(null)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')
  const pedido = useRef(0)
  const [f, alterar, limpar] = useFiltros('cancelamentos', PADRAO_CANCELAMENTOS)
  const ativos = Object.keys(filtroCancelamentos(f)).length

  function carregar() {
    const meu = ++pedido.current
    const filtro = ouNada(filtroCancelamentos(f)) ? [filtroCancelamentos(f)] : []
    window.api
      .listarCancelados(...filtro)
      .then((r) => { if (meu === pedido.current) { setItens(r); setErro('') } })
      .catch(() => { if (meu === pedido.current) setErro('Não foi possível carregar os cancelamentos.') })
    // pedidos em andamento: o filtro de tipo (Cancelado / Não renovou) não vale para eles
    Promise.resolve()
      .then(() => window.api.listarPedidosCancelamento(...filtro))
      .then((r) => { if (meu === pedido.current) setPedidos(r) })
      .catch(() => { if (meu === pedido.current) setPedidos([]) })
  }
  useEffect(carregar, [f.texto, f.tipo, f.produto])
  // o filtro de tipo (Cancelado / Não renovou) esconde os pedidos em andamento
  const pedidosVisiveis = f.tipo ? [] : pedidos ?? []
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
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5, flex: '1 1 360px' }}>
          Pedidos esperando a seguradora, seguros cancelados e os que não foram renovados. Nada é apagado: o contrato continua no histórico e pode ser reativado.
        </p>
        {!registrando && <Botao onClick={() => setRegistrando(true)} style={{ minHeight: 48, padding: '0 24px' }}>+ Registrar cancelamento</Botao>}
      </div>
      {registrando && <RegistrarCancelamento aoRegistrar={carregar} aoFechar={() => setRegistrando(false)} />}
      {aviso && <p role="status" style={{ margin: 0, color: '#1E6B3A', fontWeight: 700 }}>{aviso}</p>}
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

      {pedidosVisiveis.length > 0 && (
        <section aria-label="Pedidos em andamento" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#004182' }}>
            Pedidos em andamento <span style={{ background: '#FCEFD3', color: '#7A4B00', borderRadius: 999, padding: '2px 10px', fontSize: 15 }}>{pedidosVisiveis.length}</span>
          </h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {pedidosVisiveis.map((p) => {
              const produto = rotuloProduto(p.produto)
              return (
                <li
                  key={p.contratoId}
                  aria-label={`Pedido de cancelamento: ${produto} de ${p.clienteNome}`}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 14, background: '#fff', border: '1px solid #A88E71', borderLeft: '6px solid #A88E71' }}
                >
                  <div style={{ minWidth: 220, flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {aoAbrirCliente
                      ? <button type="button" aria-label={`Abrir ficha de ${p.clienteNome}`} onClick={() => aoAbrirCliente(p.clienteId)} style={{ ...linkCliente, alignSelf: 'flex-start' }}>{p.clienteNome}</button>
                      : <strong style={{ fontSize: 16 }}>{p.clienteNome}</strong>}
                    <span style={{ fontSize: 15, color: '#5B6672' }}>{produto} · {p.seguradora}</span>
                    <span style={{ fontSize: 15 }}>Pedido em {dataBR(p.solicitadoEm)}{p.motivo ? ` · ${p.motivo}` : ''}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Botao variante="perigo" aria-label={`Confirmar cancelamento: ${produto} de ${p.clienteNome}`} style={{ minHeight: 48 }} onClick={() => { setAviso(''); setAcao({ tipo: 'confirmar', item: p }) }}>Confirmar cancelamento</Botao>
                    <Botao variante="secundario" aria-label={`Desistir do pedido: ${produto} de ${p.clienteNome}`} style={{ minHeight: 48 }} onClick={() => { setAviso(''); setAcao({ tipo: 'desistir', item: p }) }}>Desistir do pedido</Botao>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <h2 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 800, color: '#004182' }}>Cancelados</h2>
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
      {acao && (
        <AcaoPedido
          acao={acao}
          hoje={hoje}
          aoFechar={() => setAcao(null)}
          aoFeito={(texto) => { setAcao(null); setAviso(texto); carregar() }}
        />
      )}
    </section>
  )
}

/** Confirmar (data + motivo, já preenchido com o do pedido) ou desistir do pedido, sempre com confirmação. */
function AcaoPedido({ acao, hoje, aoFechar, aoFeito }: { acao: Acao; hoje: string; aoFechar: () => void; aoFeito: (texto: string) => void }) {
  const { item } = acao
  const [data, setData] = useState(hoje)
  const [motivo, setMotivo] = useState(item.motivo ?? '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const quem = `${rotuloProduto(item.produto)} de ${item.clienteNome}`
  async function ok() {
    setErro('')
    if (acao.tipo === 'confirmar' && !data) return setErro('Informe a data do cancelamento.')
    setSalvando(true)
    try {
      if (acao.tipo === 'confirmar') {
        await window.api.confirmarCancelamento(item.contratoId, data, motivo.trim() || undefined, hoje)
        aoFeito(`Registrado: ${quem} cancelado em ${dataBR(data)}.`)
      } else {
        await window.api.desistirCancelamento(item.contratoId, hoje)
        aoFeito(`Pedido retirado: ${quem} continua ativo.`)
      }
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível concluir.'))
      setSalvando(false)
    }
  }
  return (
    <Confirmar
      aberto
      titulo={acao.tipo === 'confirmar' ? 'Confirmar o cancelamento?' : 'Desistir do pedido?'}
      mensagem={acao.tipo === 'confirmar'
        ? `A seguradora confirmou: ${quem} fica cancelado. O contrato não é apagado e pode ser reativado.`
        : `${quem}: o pedido de cancelamento é retirado e o seguro continua ativo.`}
      rotuloConfirmar={acao.tipo === 'confirmar' ? 'Sim, cancelar contrato' : 'Sim, desistir do pedido'}
      varianteConfirmar={acao.tipo === 'confirmar' ? 'perigo' : 'primario'}
      confirmarDesabilitado={salvando}
      aoConfirmar={() => void ok()}
      aoCancelar={aoFechar}
    >
      {acao.tipo === 'confirmar' && (
        <>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600 }}>
            Data do cancelamento
            <input type="date" data-foco-inicial value={data} onChange={(e) => setData(e.target.value)} style={{ height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit' }} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600 }}>
            Motivo
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} style={{ height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit' }} />
          </label>
        </>
      )}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
    </Confirmar>
  )
}
