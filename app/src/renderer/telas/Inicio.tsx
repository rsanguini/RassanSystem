import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import type { ContagemInicio } from '@/shared/tipos'
import type { EstadoBackup } from '@/shared/api'
import { Botao } from '../componentes/Botao'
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

const cartao: CSSProperties = { flex: '1 1 220px', background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }
const botaoCartao: CSSProperties = { minHeight: 44, background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: '#1B2733' }

export function Inicio({ aoAbrirRenovacoes, aoAbrirCotacoes, aoAbrirConfiguracoes, aoNovoOrcamento }: InicioProps) {
  const hoje = useHoje()
  const [n, setN] = useState<ContagemInicio | null>(null)
  const [erro, setErro] = useState('')
  const pedido = useRef(0)
  const [backup, setBackup] = useState<EstadoBackup | null>(null)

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
    <span style={{ display: 'block', fontSize: 44, fontWeight: 800, color: '#004182', lineHeight: 1 }}>{v ?? '–'}</span>
  )
  const avisos = backup ? avisosBackup(backup) : []
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, color: '#5B6672' }}>Hoje é {dataBR(hoje)}.</p>
      {aoNovoOrcamento && (
        <div>
          <Botao onClick={aoNovoOrcamento} style={{ minHeight: 48, height: 48, padding: '0 28px' }}>+ Novo orçamento</Botao>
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
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div style={cartao}>
          <button type="button" onClick={() => aoAbrirRenovacoes('ate30')} style={botaoCartao}>
            {numero(n?.ate30)}
            <span style={{ display: 'block', marginTop: 8, fontWeight: 600 }}>Vencem em até 30 dias</span>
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
            <span style={{ display: 'block', marginTop: 8, fontWeight: 600 }}>Vencem de 31 a 60 dias</span>
          </button>
        </div>
        <div style={cartao}>
          <button type="button" onClick={aoAbrirCotacoes} style={botaoCartao}>
            {numero(n?.cotacoesParaRetornar)}
            <span style={{ display: 'block', marginTop: 8, fontWeight: 600 }}>Cotações para retornar</span>
          </button>
        </div>
      </div>
    </section>
  )
}
