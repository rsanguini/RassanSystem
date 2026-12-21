import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import { PRODUTOS, type ContagemInicio, type IdSecaoAtencao, type ItemAtencao, type SecaoAtencao } from '@/shared/tipos'
import type { EstadoBackup } from '@/shared/api'
import { Botao } from '../componentes/Botao'
import { COR_FAIXA } from '../faixas'
import { useHoje } from '../useHoje'
import type { FiltroFaixa } from './Renovacoes'

export interface InicioProps {
  /** abre Renovações já filtrada */
  aoAbrirRenovacoes: (faixa: FiltroFaixa) => void
  aoAbrirCotacoes: () => void
  /** abre Configurações (botão no aviso do disco externo) */
  aoAbrirConfiguracoes?: () => void
  /** botão principal: abre o Novo orçamento */
  aoNovoOrcamento?: () => void
  /** clicar num item de "O que precisa de atenção" abre a ficha do cliente */
  aoAbrirCliente?: (clienteId: number) => void
  /** "Ver todos (N)": abre a tela da seção já com o filtro correspondente */
  aoVerTodos?: (secao: IdSecaoAtencao) => void
  /** atalhos "+ Registrar …": abrem a tela com o painel de registro aberto */
  aoRegistrar?: (tela: 'renovacoes' | 'sinistros' | 'cancelamentos') => void
}

const ATALHOS_REGISTRO: { tela: 'renovacoes' | 'sinistros' | 'cancelamentos'; rotulo: string }[] = [
  { tela: 'renovacoes', rotulo: '+ Registrar renovação' },
  { tela: 'sinistros', rotulo: '+ Registrar sinistro' },
  { tela: 'cancelamentos', rotulo: '+ Registrar cancelamento' }
]

const rotuloProduto = (p: string) => PRODUTOS.find((x) => x.id === p)?.rotulo ?? p

/** Cor de destaque de cada seção: vermelho para o que já passou, dourado para os próximos 30 dias, neutro para o resto. */
const DESTAQUE: Record<IdSecaoAtencao, { fundo: string; texto: string; borda: string }> = {
  sinistros: { ...COR_FAIXA.vencido, borda: '#A4261C' },
  cancelamentos: { ...COR_FAIXA.ate30, borda: '#A88E71' },
  vencidos: { ...COR_FAIXA.vencido, borda: '#A4261C' },
  ate30: { ...COR_FAIXA.ate30, borda: '#A88E71' },
  cotacoes: { ...COR_FAIXA.em_dia, borda: '#004182' },
  de31a60: { ...COR_FAIXA.de31a60, borda: '#CFC7BB' },
  saude: { ...COR_FAIXA.em_dia, borda: '#CFC7BB' }
}

/** Avisos de backup para o Início (vazio se está tudo em dia). */
export function avisosBackup(e: EstadoBackup): { texto: string; forte: boolean; botao: string }[] {
  const r: { texto: string; forte: boolean; botao: string }[] = []
  const fazer = 'Fazer backup em Configurações'
  if (e.ultimaFalha) r.push({ texto: `O último backup automático falhou: ${e.ultimaFalha.mensagem}`, forte: true, botao: fazer })
  if (e.localAtrasado && e.diasSemLocal !== null) {
    r.push({ texto: `O último backup neste computador foi há ${e.diasSemLocal} dias.`, forte: true, botao: fazer })
  }
  if (!e.pastaExterna) {
    r.push({ texto: 'Nenhum disco externo configurado. Os backups ficam só neste computador.', forte: false, botao: 'Escolher disco externo' })
  } else if (e.externoAtrasado) {
    const conecte = 'Conecte o disco e faça um backup.'
    r.push({
      texto: e.diasSemExterno === null
        ? `O disco externo ainda não recebeu nenhuma cópia. ${conecte}`
        : `O disco externo está há ${e.diasSemExterno} dias sem cópia. ${conecte}`,
      forte: true,
      botao: fazer
    })
  }
  return r
}

const cartao: CSSProperties = { flex: '1 1 220px', background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }
const botaoCartao: CSSProperties = { minHeight: 44, background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: '#1B2733' }

export function Inicio({ aoAbrirRenovacoes, aoAbrirCotacoes, aoAbrirConfiguracoes, aoNovoOrcamento, aoAbrirCliente, aoVerTodos, aoRegistrar }: InicioProps) {
  const hoje = useHoje()
  const [n, setN] = useState<ContagemInicio | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)
  const [backup, setBackup] = useState<EstadoBackup | null>(null)
  const [atencao, setAtencao] = useState<SecaoAtencao[] | null>(null)

  useEffect(() => {
    let ativo = true
    // a lista de atenção é o centro do Início, mas se falhar os cartões e o resto continuam
    Promise.resolve()
      .then(() => window.api.listarAtencao(hoje))
      .then((r) => ativo && setAtencao(r))
      .catch(() => ativo && setAtencao(null))
    return () => {
      ativo = false
    }
  }, [hoje])

  useEffect(() => {
    let ativo = true
    // aviso é secundário: se falhar, o Início continua normal
    Promise.resolve()
      .then(() => window.api.obterEstadoBackup())
      .then((e) => ativo && setBackup(e))
      .catch(() => undefined)
    return () => {
      ativo = false
    }
  }, [hoje])

  useEffect(() => {
    const meu = ++pedido.current
    window.api
      .contarInicio(hoje)
      .then((r) => {
        if (meu !== pedido.current) return
        setN(r)
        setErro('')
      })
      .catch(() => meu === pedido.current && setErro('Não foi possível carregar o resumo.'))
  }, [hoje])

  const numero = (v: number | undefined) => (
    <span style={{ display: 'block', fontSize: 32, fontWeight: 800, color: '#004182', lineHeight: 1 }}>{v ?? '–'}</span>
  )
  const avisos = backup ? avisosBackup(backup) : []
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, color: '#5B6672' }}>Hoje é {dataBR(hoje)}.</p>
      {(aoNovoOrcamento || aoRegistrar) && (
        <div role="group" aria-label="Registrar" style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          {aoNovoOrcamento && <Botao onClick={aoNovoOrcamento} style={{ minHeight: 48, height: 48, padding: '0 28px' }}>+ Novo orçamento</Botao>}
          {aoRegistrar && ATALHOS_REGISTRO.map((a) => (
            <Botao key={a.tela} variante="secundario" onClick={() => aoRegistrar(a.tela)} style={{ minHeight: 48, height: 48, padding: '0 20px' }}>{a.rotulo}</Botao>
          ))}
        </div>
      )}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {avisos.map((aviso, i) => (
        <div
          key={i}
          role="status"
          style={{
            display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, borderRadius: 12, padding: '12px 16px', fontSize: 16,
            background: aviso.forte ? '#FBE4E1' : '#EEF3F9', color: aviso.forte ? '#A4261C' : '#1B2733',
            border: `1px solid ${aviso.forte ? '#E8B4AD' : '#C9D6E6'}`
          }}
        >
          <span>
            <strong>{aviso.forte ? 'Atenção: ' : 'Backup: '}</strong>
            {aviso.texto}
          </span>
          {aoAbrirConfiguracoes && (
            <button
              type="button"
              onClick={aoAbrirConfiguracoes}
              style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, border: '1px solid currentColor', background: '#fff', color: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
            >
              {aviso.botao}
            </button>
          )}
        </div>
      ))}
      {atencao && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: '#004182' }}>O que precisa de atenção</h2>
          {atencao.length === 0 && (
            <p role="status" style={{ margin: 0, padding: '20px 24px', background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, fontSize: 16, color: '#1E6B3A', fontWeight: 600 }}>
              Nada pendente por enquanto. Sem sinistros em andamento, vencimentos próximos ou retornos atrasados.
            </p>
          )}
          {atencao.map((sec) => <SecaoAtencaoCartao key={sec.id} secao={sec} hoje={hoje} aoAbrirCliente={aoAbrirCliente} aoVerTodos={aoVerTodos} />)}
        </div>
      )}
      <h2 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 800, color: '#004182' }}>Atalhos</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div style={cartao}>
          <button type="button" onClick={() => aoAbrirRenovacoes('ate30')} style={botaoCartao}>
            {numero(n?.ate30)}
            <span style={{ display: 'block', marginTop: 4, fontWeight: 600 }}>Vencem em até 30 dias</span>
          </button>
          {n && n.vencidos > 0 && (
            <button
              type="button"
              onClick={() => aoAbrirRenovacoes('vencido')}
              style={{ background: '#FBE4E1', color: '#A4261C', border: 0, borderRadius: 999, padding: '0 16px', minHeight: 44, fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
            >
              {n.vencidos} {n.vencidos === 1 ? 'vencido' : 'vencidos'}
            </button>
          )}
        </div>
        <div style={cartao}>
          <button type="button" onClick={() => aoAbrirRenovacoes('de31a60')} style={botaoCartao}>
            {numero(n?.de31a60)}
            <span style={{ display: 'block', marginTop: 4, fontWeight: 600 }}>Vencem de 31 a 60 dias</span>
          </button>
        </div>
        <div style={cartao}>
          <button type="button" onClick={aoAbrirCotacoes} style={botaoCartao}>
            {numero(n?.cotacoesParaRetornar)}
            <span style={{ display: 'block', marginTop: 4, fontWeight: 600 }}>Cotações para retornar</span>
          </button>
        </div>
      </div>
    </section>
  )
}

function SecaoAtencaoCartao({ secao, hoje, aoAbrirCliente, aoVerTodos }: {
  secao: SecaoAtencao; hoje: string; aoAbrirCliente?: (id: number) => void; aoVerTodos?: (id: IdSecaoAtencao) => void
}) {
  const cor = DESTAQUE[secao.id]
  return (
    <section aria-label={secao.titulo} style={{ background: '#fff', border: '1px solid #E5DFD6', borderLeft: `6px solid ${cor.borda}`, borderRadius: 14, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#1B2733' }}>
          {secao.titulo} <span style={{ background: cor.fundo, color: cor.texto, borderRadius: 999, padding: '2px 10px', fontSize: 15, fontWeight: 700 }}>{secao.total}</span>
        </h3>
        {aoVerTodos && (
          <button
            type="button"
            onClick={() => aoVerTodos(secao.id)}
            style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, border: '1px solid #004182', background: '#fff', color: '#004182', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            Ver todos ({secao.total})
          </button>
        )}
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {secao.itens.map((it, i) => <ItemAtencaoLinha key={`${it.clienteId}-${it.produto}-${it.data}-${i}`} item={it} cor={cor} aoAbrirCliente={aoAbrirCliente} />)}
      </ul>
    </section>
  )
}

function ItemAtencaoLinha({ item, cor, aoAbrirCliente }: { item: ItemAtencao; cor: { fundo: string; texto: string }; aoAbrirCliente?: (id: number) => void }) {
  const conteudo = (
    <>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, textAlign: 'left' }}>
        <span style={{ fontSize: 16, fontWeight: 700, color: '#004182' }}>{item.clienteNome}</span>
        <span style={{ fontSize: 15, color: '#5B6672' }}>{rotuloProduto(item.produto)} · {item.motivo}</span>
      </span>
      <span style={{ background: cor.fundo, color: cor.texto, borderRadius: 999, padding: '2px 12px', fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}>{dataBR(item.data)}</span>
    </>
  )
  const estilo: CSSProperties = { width: '100%', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '4px 6px', border: 0, borderTop: '1px solid #EFE9E0', background: 'none', fontFamily: 'inherit', borderRadius: 0 }
  return (
    <li>
      {aoAbrirCliente ? (
        <button type="button" aria-label={`Abrir ficha de ${item.clienteNome}: ${rotuloProduto(item.produto)}, ${item.motivo}`} onClick={() => aoAbrirCliente(item.clienteId)} style={{ ...estilo, cursor: 'pointer' }}>{conteudo}</button>
      ) : (
        <div style={estilo}>{conteudo}</div>
      )}
    </li>
  )
}
