import { useId, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { Botao } from './Botao'

export interface SeletorFiltro {
  id: string
  rotulo: string
  /** '' = sem filtro */
  valor: string
  opcoes: { valor: string; rotulo: string }[]
  aoMudar: (valor: string) => void
  /** texto da opção sem filtro (padrão "Todos") */
  todos?: string
}

export interface BarraFiltrosProps {
  /** nome do campo de busca para leitores de tela e testes */
  rotuloBusca: string
  placeholder: string
  texto: string
  aoMudarTexto: (texto: string) => void
  seletores?: SeletorFiltro[]
  /** quantos filtros estão ligados (texto conta); 0 esconde "Limpar filtros" */
  ativos: number
  aoLimpar: () => void
  /** quantos resultados a lista tem agora; null enquanto carrega */
  total?: number | null
  /** botões de atalho (chips) logo abaixo da busca */
  children?: ReactNode
  /** botão ao lado da busca (ex.: "+ Novo cliente") */
  acao?: ReactNode
}

export const campoFiltro: CSSProperties = {
  height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit',
  color: '#1B2733', background: '#fff', boxSizing: 'border-box'
}

const lupa = 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3'

/**
 * Barra de busca e filtros igual em todas as listas: busca com lupa e botão de limpar, seletores, atalhos, "Limpar filtros" e
 * a contagem de resultados. Esc dentro da busca apaga o texto.
 */
export function BarraFiltros(p: BarraFiltrosProps) {
  const idBusca = useId()
  const aoTeclar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && p.texto) { e.preventDefault(); p.aoMudarTexto('') }
  }
  return (
    <div style={{ background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 320px', minWidth: 0 }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5B6672" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ position: 'absolute', left: 14, top: 14, pointerEvents: 'none' }}>
            <path d={lupa} />
          </svg>
          <input
            id={idBusca}
            role="searchbox"
            aria-label={p.rotuloBusca}
            value={p.texto}
            onChange={(e) => p.aoMudarTexto(e.target.value)}
            onKeyDown={aoTeclar}
            placeholder={p.placeholder}
            autoComplete="off"
            style={{ ...campoFiltro, width: '100%', paddingLeft: 42, paddingRight: p.texto ? 48 : 14 }}
          />
          {p.texto && (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => { p.aoMudarTexto(''); document.getElementById(idBusca)?.focus() }}
              style={{ position: 'absolute', right: 2, top: 2, width: 44, height: 44, border: 0, background: 'none', cursor: 'pointer', color: '#5B6672', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>
        {p.acao}
      </div>

      {p.seletores && p.seletores.length > 0 && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {p.seletores.map((s) => (
            <label key={s.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 15, fontWeight: 600, color: '#5B6672', flex: '1 1 170px', maxWidth: 260 }}>
              {s.rotulo}
              <select
                value={s.valor}
                onChange={(e) => s.aoMudar(e.target.value)}
                style={{ ...campoFiltro, padding: '0 10px', borderColor: s.valor ? '#004182' : '#CFC7BB', fontWeight: s.valor ? 700 : 400 }}
              >
                <option value="">{s.todos ?? 'Todos'}</option>
                {s.opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}

      {p.children && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{p.children}</div>}

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <span aria-live="polite" data-testid="contagem" style={{ fontSize: 15, color: '#5B6672', fontWeight: 600 }}>
          {p.total === null || p.total === undefined ? '' : `${p.total} ${p.total === 1 ? 'resultado' : 'resultados'}`}
        </span>
        {p.ativos > 0 && <Botao variante="secundario" onClick={p.aoLimpar} style={{ fontSize: 15 }}>Limpar filtros</Botao>}
      </div>
    </div>
  )
}

export interface SemResultadosProps {
  texto: string
  /** quantos filtros estão ligados (texto conta) */
  ativos: number
  aoLimpar: () => void
  /** frase quando não há filtro nenhum (lista realmente vazia) */
  vazio: string
  /** frase quando há filtros mas não há texto (padrão: "Nenhum resultado com esses filtros.") */
  vazioFiltrado?: string
}

/** Lista vazia: sem filtro, diz que não há nada; com filtro, diz por quê e oferece limpar. */
export function SemResultados({ texto, ativos, aoLimpar, vazio, vazioFiltrado }: SemResultadosProps) {
  const t = texto.trim()
  return (
    <div role="note" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', padding: '16px 4px', color: '#5B6672', fontSize: 16 }}>
      <span>{ativos === 0 ? vazio : t ? `Nenhum resultado para “${t}”.` : (vazioFiltrado ?? 'Nenhum resultado com esses filtros.')}</span>
      {ativos > 0 && <Botao variante="secundario" onClick={aoLimpar}>Limpar filtros</Botao>}
    </div>
  )
}

/** Atalho em forma de botão ligado/desligado (mesmo visual dos chips das listas). */
export function ChipFiltro({ ativo, children, ...p }: { ativo: boolean; children: ReactNode; onClick: () => void; 'aria-label'?: string }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      {...p}
      style={{
        minHeight: 44, padding: '0 16px', borderRadius: 999, fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
        border: '1px solid #004182', background: ativo ? '#004182' : '#fff', color: ativo ? '#fff' : '#004182'
      }}
    >
      {children}
    </button>
  )
}
