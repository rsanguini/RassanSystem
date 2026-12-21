import { useEffect, useRef, useState } from 'react'
import { exibirDocumento, exibirTelefone } from '@/shared/campos'
import { SeloSemContato } from '../componentes/SeloSemContato'
import { dataBR, hojeISO } from '@/shared/data'
import { PRODUTOS, SITUACOES_CONTRATO_FILTRO, type ResumoCliente, type TipoCliente } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { BarraFiltros, ChipFiltro, SemResultados } from '../componentes/BarraFiltros'
import { COR_FAIXA, textoDias } from '../faixas'
import { filtroClientes, PADRAO_CLIENTES, useFiltros, useSeguradoras, type ChipCliente } from '../filtros'
import { Ficha } from './Ficha'

const CHIPS: { id: ChipCliente; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'pessoa', rotulo: 'Pessoa' },
  { id: 'empresa', rotulo: 'Empresa' },
  { id: 'vence30', rotulo: 'Vence em 30 dias' }
]

const ROTULO_TIPO: Record<TipoCliente, string> = { pessoa: 'Pessoa', empresa: 'Empresa' }

type Vista = { tela: 'lista' } | { tela: 'ficha'; id: number | null }

export interface ClientesProps {
  /** abre direto a ficha deste cliente (vindo de Renovações) */
  abrirId?: number | null
  /** na ficha aberta por abrirId, rola até este contrato e o destaca (vindo de Planos de saúde) */
  focoContratoId?: number | null
}

export function Clientes({ abrirId = null, focoContratoId = null }: ClientesProps = {}) {
  const [vista, setVista] = useState<Vista>(abrirId ? { tela: 'ficha', id: abrirId } : { tela: 'lista' })
  const [f, mudar, limpar] = useFiltros('clientes', PADRAO_CLIENTES)
  const seguradoras = useSeguradoras()
  const [lista, setLista] = useState<ResumoCliente[] | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)

  useEffect(() => {
    if (vista.tela !== 'lista') return
    const filtro = filtroClientes(f)
    const meu = ++pedido.current
    window.api
      .listarClientes(filtro, hojeISO())
      .then((r) => {
        if (meu !== pedido.current) return
        setLista(r)
        setErro('')
      })
      .catch(() => meu === pedido.current && setErro('Não foi possível carregar os clientes.'))
  }, [vista, f])

  if (vista.tela === 'ficha') {
    return (
      <Ficha
        id={vista.id}
        focoContratoId={vista.id === abrirId ? focoContratoId : null}
        aoVoltar={() => setVista({ tela: 'lista' })}
        aoSalvarNovo={(id) => setVista({ tela: 'ficha', id })}
      />
    )
  }

  const hoje = hojeISO()
  const ativos = Object.keys(filtroClientes(f)).length
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <BarraFiltros
        rotuloBusca="Buscar cliente"
        placeholder="Nome, CPF/CNPJ, telefone, e-mail ou placa"
        texto={f.texto}
        aoMudarTexto={(texto) => mudar({ texto })}
        seletores={[
          { id: 'produto', rotulo: 'Produto', valor: f.produto, opcoes: PRODUTOS.map((p) => ({ valor: p.id, rotulo: p.rotulo })), aoMudar: (v) => mudar({ produto: v as typeof f.produto }) },
          { id: 'seguradora', rotulo: 'Seguradora', valor: f.seguradora, opcoes: seguradoras.map((x) => ({ valor: x, rotulo: x })), aoMudar: (seguradora) => mudar({ seguradora }) },
          { id: 'situacao', rotulo: 'Situação do contrato', valor: f.situacao, opcoes: Object.entries(SITUACOES_CONTRATO_FILTRO).map(([valor, rotulo]) => ({ valor, rotulo })), aoMudar: (v) => mudar({ situacao: v as typeof f.situacao }) }
        ]}
        ativos={ativos}
        aoLimpar={limpar}
        total={lista && !erro ? lista.length : null}
        acao={<Botao style={{ height: 48 }} onClick={() => setVista({ tela: 'ficha', id: null })}>+ Novo cliente</Botao>}
      >
        {CHIPS.map((c) => <ChipFiltro key={c.id} ativo={f.chip === c.id} onClick={() => mudar({ chip: c.id })}>{c.rotulo}</ChipFiltro>)}
        <ChipFiltro ativo={f.semContato} onClick={() => mudar({ semContato: !f.semContato })}>Sem contato</ChipFiltro>
      </BarraFiltros>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {lista && lista.length === 0 && !erro && (
        <SemResultados texto={f.texto} ativos={ativos} aoLimpar={limpar} vazio="Nenhum cliente encontrado." />
      )}
      {lista && lista.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 12, fontSize: 16 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#5B6672', fontSize: 14 }}>
              <th style={{ padding: '12px 14px' }}>Nome</th>
              <th style={{ padding: '12px 14px' }}>Tipo</th>
              <th style={{ padding: '12px 14px' }}>CPF/CNPJ</th>
              <th style={{ padding: '12px 14px' }}>Telefone</th>
              <th style={{ padding: '12px 14px' }}>Próximo vencimento</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} style={{ borderTop: '1px solid #E5DFD6' }}>
                <td style={{ padding: '6px 14px' }}>
                  <button
                    type="button"
                    onClick={() => setVista({ tela: 'ficha', id: c.id })}
                    style={{ minHeight: 44, background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 700, color: '#004182', cursor: 'pointer', textAlign: 'left' }}
                  >
                    {c.nome}
                  </button>
                  {c.semContato && <> <SeloSemContato /></>}
                </td>
                <td style={{ padding: '6px 14px' }}>{ROTULO_TIPO[c.tipo]}</td>
                <td style={{ padding: '6px 14px' }}>{c.documento ? exibirDocumento(c.documento) : '—'}</td>
                <td style={{ padding: '6px 14px' }}>{c.telefone ? exibirTelefone(c.telefone) : '—'}</td>
                <td style={{ padding: '6px 14px' }}>
                  {c.proximoVencimento && c.faixa ? (
                    <span>
                      <span>{dataBR(c.proximoVencimento)}</span>{' '}
                      <span style={{ fontSize: 13, fontWeight: 600, padding: '3px 10px', borderRadius: 12, background: COR_FAIXA[c.faixa].fundo, color: COR_FAIXA[c.faixa].texto }}>
                        {textoDias(c.proximoVencimento, hoje)}
                      </span>
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
