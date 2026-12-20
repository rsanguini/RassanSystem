import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import { PRODUTOS, type ItemSinistro, type Produto, type SituacaoSinistro, SITUACOES_SINISTRO } from '@/shared/tipos'
import { limparErro } from '../componentes/FormContrato'
import { ControleSituacaoSinistro, SeloSituacaoSinistro } from '../componentes/SituacaoSinistro'

type Filtro = 'andamento' | 'encerrados' | 'todos'
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'andamento', rotulo: 'Em andamento' },
  { id: 'encerrados', rotulo: 'Encerrados' },
  { id: 'todos', rotulo: 'Todos' }
]
const EM_ANDAMENTO: SituacaoSinistro[] = ['aberto', 'em_analise']
const rotuloProduto = (p: Produto) => PRODUTOS.find((x) => x.id === p)?.rotulo ?? p

const chip = (ativo: boolean): CSSProperties => ({
  minHeight: 44, padding: '0 16px', borderRadius: 999, fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
  border: '1px solid #004182', background: ativo ? '#004182' : '#fff', color: ativo ? '#fff' : '#004182'
})
export const linkCliente: CSSProperties = {
  background: 'none', border: 0, padding: '0 4px', margin: '0 -4px', minHeight: 44, fontSize: 16, fontWeight: 700,
  color: '#004182', cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit'
}

export interface SinistrosProps {
  /** abre a ficha do cliente (o nome vira botão quando existe) */
  aoAbrirCliente?: (clienteId: number) => void
}

/**
 * Todos os sinistros, na ordem que o main manda (abertos e em análise primeiro, do mais antigo; depois os fechados).
 * Registrar um sinistro novo e anexar PDF é na ficha do cliente, no contrato.
 */
export function Sinistros({ aoAbrirCliente }: SinistrosProps) {
  const [itens, setItens] = useState<ItemSinistro[] | null>(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('andamento')
  // sinistros trocados nesta tela: ficam onde estão até o filtro mudar (a linha não some nem pula sob o mouse)
  const [mantidos, setMantidos] = useState<Set<number>>(new Set())
  const pedido = useRef(0)

  function carregar() {
    const meu = ++pedido.current
    window.api
      .listarSinistros()
      .then((r) => { if (meu === pedido.current) { setItens(r); setErro('') } })
      .catch(() => { if (meu === pedido.current) setErro('Não foi possível carregar os sinistros.') })
  }
  useEffect(carregar, [])
  useEffect(() => () => { pedido.current++ }, [])

  function escolher(f: Filtro) {
    if (f === filtro) return
    setFiltro(f); setMantidos(new Set()); setAviso('')
    carregar()
  }

  async function mudar(it: ItemSinistro, nova: SituacaoSinistro) {
    setErro(''); setAviso('')
    try {
      await window.api.mudarSituacaoSinistro(it.id, nova)
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível mudar a situação do sinistro.'))
      return
    }
    setItens((cur) => cur && cur.map((x) => (x.id === it.id ? { ...x, situacao: nova } : x)))
    setMantidos((m) => new Set(m).add(it.id))
    setAviso(`Sinistro ${it.tipo} de ${it.clienteNome}: ${SITUACOES_SINISTRO[nova]}.`)
  }

  const visiveis = (itens ?? []).filter((i) =>
    filtro === 'todos' || mantidos.has(i.id) || (filtro === 'andamento') === EM_ANDAMENTO.includes(i.situacao))

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5 }}>
        Ocorrências de cada seguro, com andamento e PDFs do processo. Nada é apagado, só encerrado. Para registrar um sinistro novo, abra a ficha do cliente.
      </p>
      <div role="group" aria-label="Filtrar sinistros" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {FILTROS.map((f) => (
          <button key={f.id} type="button" aria-label={`Filtrar: ${f.rotulo}`} aria-pressed={filtro === f.id} onClick={() => escolher(f.id)} style={chip(filtro === f.id)}>
            {f.rotulo}
          </button>
        ))}
      </div>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {aviso && <p role="status" style={{ margin: 0, color: '#1E6B3A', fontWeight: 600 }}>{aviso}</p>}
      {itens && visiveis.length === 0 && !erro && (
        <p style={{ margin: 0, padding: '16px 4px', color: '#5B6672' }}>
          {itens.length === 0
            ? 'Nenhum sinistro registrado ainda.'
            : filtro === 'andamento' ? 'Nenhum sinistro em andamento.' : 'Nenhum sinistro encerrado.'}
        </p>
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {visiveis.map((it) => (
          <li
            key={it.id}
            aria-label={`Sinistro ${it.tipo} de ${it.clienteNome}`}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 14, background: '#fff', border: '1px solid #E5DFD6' }}
          >
            <div style={{ minWidth: 220, flex: '1 1 260px' }}>
              {aoAbrirCliente ? (
                <button type="button" data-testid="cliente" aria-label={`Abrir ficha de ${it.clienteNome}`} onClick={() => aoAbrirCliente(it.clienteId)} style={linkCliente}>
                  {it.clienteNome}
                </button>
              ) : (
                <strong data-testid="cliente" style={{ fontSize: 16 }}>{it.clienteNome}</strong>
              )}
              <div style={{ color: '#5B6672', fontSize: 15 }}>{rotuloProduto(it.produto)} · {it.seguradora}</div>
              <div style={{ fontSize: 15, marginTop: 2 }}><strong>{it.tipo}</strong>{it.descricao ? ` — ${it.descricao}` : ''}</div>
              <div style={{ fontSize: 15, color: '#5B6672', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span>Ocorrido em {dataBR(it.data)}</span>
                <SeloSituacaoSinistro situacao={it.situacao} />
              </div>
            </div>
            <ControleSituacaoSinistro
              rotulo={`Situação do sinistro ${it.tipo} de ${it.clienteNome} em ${dataBR(it.data)}`}
              situacao={it.situacao}
              aoMudar={(s) => void mudar(it, s)}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
