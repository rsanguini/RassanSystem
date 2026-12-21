import { useEffect, useState } from 'react'
import { dataBR } from '@/shared/data'
import type { ItemLixeira } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { BarraFiltros, SemResultados } from '../componentes/BarraFiltros'
import { filtroLixeira, ouNada, PADRAO_LIXEIRA, useFiltros } from '../filtros'

export function Lixeira() {
  const [itens, setItens] = useState<ItemLixeira[] | null>(null)
  const [erro, setErro] = useState('')
  const [f, alterar, limpar] = useFiltros('lixeira', PADRAO_LIXEIRA)
  const ativos = f.texto.trim() ? 1 : 0

  async function carregar() {
    try {
      const filtro = filtroLixeira(f)
      setItens(await window.api.listarLixeira(...(ouNada(filtro) ? [filtro] : [])))
      setErro('')
    } catch {
      setErro('Não foi possível carregar a Lixeira.')
    }
  }

  useEffect(() => {
    void carregar()
  }, [f.texto])

  async function restaurar(id: number) {
    try {
      await window.api.restaurarCliente(id)
      await carregar()
    } catch {
      setErro('Não foi possível restaurar o cliente.')
    }
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5 }}>
        Clientes apagados ficam aqui por 90 dias. Depois disso são removidos de vez.
      </p>
      <BarraFiltros
        rotuloBusca="Buscar na Lixeira"
        placeholder="Nome do cliente"
        texto={f.texto}
        aoMudarTexto={(texto) => alterar({ texto })}
        ativos={ativos}
        aoLimpar={limpar}
        total={itens && !erro ? itens.length : null}
      />
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {itens && itens.length === 0 && !erro && <SemResultados texto={f.texto} ativos={ativos} aoLimpar={limpar} vazio="A Lixeira está vazia." />}
      {itens && itens.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 12, fontSize: 16 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#5B6672', fontSize: 14 }}>
              <th style={{ padding: '12px 14px' }}>Cliente</th>
              <th style={{ padding: '12px 14px' }}>Apagado em</th>
              <th style={{ padding: '12px 14px' }}>Faltam</th>
              <th style={{ padding: '12px 14px' }} />
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.id} style={{ borderTop: '1px solid #E5DFD6' }}>
                <td style={{ padding: '8px 14px', fontWeight: 700 }}>{i.nome}</td>
                <td style={{ padding: '8px 14px' }}>{dataBR(i.apagadoEm)}</td>
                <td style={{ padding: '8px 14px' }}>{i.diasRestantes} {i.diasRestantes === 1 ? 'dia' : 'dias'}</td>
                <td style={{ padding: '8px 14px' }}>
                  <Botao aria-label={`Restaurar ${i.nome}`} onClick={() => void restaurar(i.id)}>Restaurar</Botao>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
