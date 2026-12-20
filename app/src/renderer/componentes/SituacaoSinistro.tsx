import type { CSSProperties } from 'react'
import { SITUACOES_SINISTRO, type SituacaoSinistro } from '@/shared/tipos'

const SITUACOES = Object.keys(SITUACOES_SINISTRO) as SituacaoSinistro[]

/** Cores do selo; o texto da situação aparece sempre (a cor nunca é a única informação). */
const COR: Record<SituacaoSinistro, { fundo: string; texto: string }> = {
  aberto: { fundo: '#FCEFD3', texto: '#7A4B00' },
  em_analise: { fundo: '#EAF1F8', texto: '#004182' },
  pago: { fundo: '#E3F2E8', texto: '#1E6B3A' },
  negado: { fundo: '#FBE4E1', texto: '#A4261C' },
  encerrado: { fundo: '#F1EBE3', texto: '#5B4A36' }
}

export function SeloSituacaoSinistro({ situacao }: { situacao: SituacaoSinistro }) {
  const c = COR[situacao]
  return (
    <span data-testid="situacao" style={{ background: c.fundo, color: c.texto, borderRadius: 999, padding: '2px 10px', fontSize: 15, fontWeight: 600 }}>
      {SITUACOES_SINISTRO[situacao]}
    </span>
  )
}

const opcao = (ativo: boolean): CSSProperties => ({
  minHeight: 44, padding: '0 14px', borderRadius: 8, fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
  border: '1px solid #004182', background: ativo ? '#004182' : '#fff', color: ativo ? '#fff' : '#004182'
})

export interface ControleSituacaoSinistroProps {
  /** nome do grupo para leitores de tela: diz de qual sinistro se trata */
  rotulo: string
  situacao: SituacaoSinistro
  aoMudar: (nova: SituacaoSinistro) => void
}

/** Os cinco botões de situação; clicar na situação atual não faz nada. */
export function ControleSituacaoSinistro({ rotulo, situacao, aoMudar }: ControleSituacaoSinistroProps) {
  return (
    <div role="group" aria-label={rotulo} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {SITUACOES.map((s) => (
        <button key={s} type="button" aria-pressed={situacao === s} onClick={() => { if (s !== situacao) aoMudar(s) }} style={opcao(situacao === s)}>
          {SITUACOES_SINISTRO[s]}
        </button>
      ))}
    </div>
  )
}
