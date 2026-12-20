import { useEffect, useRef, useState } from 'react'
import { dataBR, hojeISO } from '@/shared/data'
import { diasParaVencer } from '@/shared/dominio'
import type { FiltroClientes, ResumoCliente, TipoCliente } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { Ficha } from './Ficha'

type Chip = 'todos' | 'pessoa' | 'empresa' | 'vence30'
const CHIPS: { id: Chip; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'pessoa', rotulo: 'Pessoa' },
  { id: 'empresa', rotulo: 'Empresa' },
  { id: 'vence30', rotulo: 'Vence em 30 dias' }
]

const COR_FAIXA = {
  vencido: { fundo: '#FBE4E1', texto: '#A4261C' },
  ate30: { fundo: '#FCEFD3', texto: '#7A4B00' },
  de31a60: { fundo: '#F1EBE3', texto: '#5B4A36' },
  em_dia: { fundo: '#EAF1F8', texto: '#004182' }
} as const

function textoDias(fim: string, hoje: string): string {
  const d = diasParaVencer(fim, hoje)
  if (d < 0) return `vencido há ${-d} ${-d === 1 ? 'dia' : 'dias'}`
  if (d === 0) return 'vence hoje'
  return `em ${d} ${d === 1 ? 'dia' : 'dias'}`
}

const ROTULO_TIPO: Record<TipoCliente, string> = { pessoa: 'Pessoa', empresa: 'Empresa' }

type Vista = { tela: 'lista' } | { tela: 'ficha'; id: number | null }

export interface ClientesProps {
  /** abre direto a ficha deste cliente (vindo de Renovações) */
  abrirId?: number | null
}

export function Clientes({ abrirId = null }: ClientesProps = {}) {
  const [vista, setVista] = useState<Vista>(abrirId ? { tela: 'ficha', id: abrirId } : { tela: 'lista' })
  const [chip, setChip] = useState<Chip>('todos')
  const [texto, setTexto] = useState('')
  const [lista, setLista] = useState<ResumoCliente[] | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)

  useEffect(() => {
    if (vista.tela !== 'lista') return
    const filtro: FiltroClientes = {}
    if (texto.trim()) filtro.texto = texto.trim()
    if (chip === 'pessoa' || chip === 'empresa') filtro.tipo = chip
    if (chip === 'vence30') filtro.vence30 = true
    const meu = ++pedido.current
    window.api
      .listarClientes(filtro, hojeISO())
      .then((r) => {
        if (meu !== pedido.current) return
        setLista(r)
        setErro('')
      })
      .catch(() => meu === pedido.current && setErro('Não foi possível carregar os clientes.'))
  }, [vista, chip, texto])

  if (vista.tela === 'ficha') {
    return (
      <Ficha
        id={vista.id}
        aoVoltar={() => setVista({ tela: 'lista' })}
        aoSalvarNovo={(id) => setVista({ tela: 'ficha', id })}
      />
    )
  }

  const hoje = hojeISO()
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <input
          aria-label="Buscar cliente"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Buscar por nome, CPF, CNPJ ou placa"
          style={{ flex: '1 1 320px', minWidth: 0, height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 16px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff' }}
        />
        <Botao style={{ height: 48 }} onClick={() => setVista({ tela: 'ficha', id: null })}>+ Novo cliente</Botao>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {CHIPS.map((c) => {
          const ativo = chip === c.id
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={ativo}
              onClick={() => setChip(c.id)}
              style={{ minHeight: 44, padding: '0 18px', borderRadius: 22, fontSize: 15, fontWeight: 600, cursor: 'pointer', border: '1px solid #004182', background: ativo ? '#004182' : '#fff', color: ativo ? '#fff' : '#004182' }}
            >
              {c.rotulo}
            </button>
          )
        })}
      </div>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {lista && lista.length === 0 && !erro && <p style={{ margin: 0, padding: '24px 14px', color: '#5B6672' }}>Nenhum cliente encontrado.</p>}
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
                </td>
                <td style={{ padding: '6px 14px' }}>{ROTULO_TIPO[c.tipo]}</td>
                <td style={{ padding: '6px 14px' }}>{c.documento ?? '—'}</td>
                <td style={{ padding: '6px 14px' }}>{c.telefone ?? '—'}</td>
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
