import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { PRODUTOS, type ResultadoBuscaRapida } from '@/shared/tipos'
import { useHoje } from '../useHoje'
import { campoFiltro } from './BarraFiltros'

export interface BuscaRapidaProps {
  /** abre a ficha do cliente */
  aoAbrirCliente: (id: number) => void
  /** abre a lista de Clientes já buscando este texto (quando há mais do que as sugestões) */
  aoVerTodos?: (texto: string) => void
}

const rotuloProduto = (p: string) => PRODUTOS.find((x) => x.id === p)?.rotulo ?? p

/** Quem está digitando em um campo: as teclas de atalho ("/") não devem roubar a digitação. */
function digitando(alvo: EventTarget | null): boolean {
  const e = alvo as HTMLElement | null
  if (!e || !e.tagName) return false
  return e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT' || e.isContentEditable
}

/**
 * Busca rápida do topo do programa, sempre visível: Ctrl+K (ou "/") foca; digite e escolha (setas + Enter, ou clique).
 * Mostra até 8 clientes com CPF/CNPJ parcial e os produtos ativos. Esc fecha e limpa.
 */
export function BuscaRapida({ aoAbrirCliente, aoVerTodos }: BuscaRapidaProps) {
  const hoje = useHoje()
  const id = useId()
  const entrada = useRef<HTMLInputElement>(null)
  const pedido = useRef(0)
  const [texto, setTexto] = useState('')
  const [achados, setAchados] = useState<ResultadoBuscaRapida[] | null>(null)
  const [aberta, setAberta] = useState(false)
  const [ativo, setAtivo] = useState(-1)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    const aoTeclar = (e: globalThis.KeyboardEvent) => {
      const atalhoK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'
      const barra = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !digitando(e.target)
      if (!atalhoK && !barra) return
      e.preventDefault()
      entrada.current?.focus()
      entrada.current?.select()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])

  useEffect(() => {
    const meu = ++pedido.current
    const t = texto.trim()
    if (!t) { setAchados(null); setAtivo(-1); setErro(false); return }
    Promise.resolve()
      .then(() => window.api.buscaRapida(t, hoje))
      .then((r) => { if (meu === pedido.current) { setAchados(r); setAtivo(-1); setErro(false) } })
      .catch(() => { if (meu === pedido.current) { setAchados([]); setErro(true) } })
  }, [texto, hoje])
  useEffect(() => () => { pedido.current++ }, [])

  const t = texto.trim()
  const linhaVerTodos = achados !== null && achados.length >= 8 && Boolean(aoVerTodos)
  const total = (achados?.length ?? 0) + (linhaVerTodos ? 1 : 0)
  const mostrar = aberta && t !== '' && achados !== null

  function fechar(limpar: boolean) {
    setAberta(false)
    setAtivo(-1)
    if (limpar) { setTexto(''); setAchados(null) }
  }
  function abrir(i: number) {
    const r = achados?.[i]
    if (r) { fechar(true); aoAbrirCliente(r.id); return }
    if (linhaVerTodos && i === achados!.length) { const q = t; fechar(true); aoVerTodos!(q) }
  }
  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && total > 0) { e.preventDefault(); setAberta(true); setAtivo((a) => (a + 1) % total) }
    else if (e.key === 'ArrowUp' && total > 0) { e.preventDefault(); setAberta(true); setAtivo((a) => (a <= 0 ? total - 1 : a - 1)) }
    else if (e.key === 'Enter') {
      if (!mostrar || total === 0) return
      e.preventDefault()
      abrir(ativo >= 0 ? ativo : 0)
    } else if (e.key === 'Escape') {
      if (aberta || texto) { e.preventDefault(); fechar(true) }
      entrada.current?.blur()
    }
  }

  return (
    <div role="search" style={{ position: 'relative', width: '100%', maxWidth: 560 }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5B6672" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ position: 'absolute', left: 14, top: 14, pointerEvents: 'none' }}>
        <path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" />
      </svg>
      <input
        ref={entrada}
        role="combobox"
        aria-label="Busca rápida de clientes"
        aria-expanded={mostrar}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={mostrar && ativo >= 0 ? `${id}-op-${ativo}` : undefined}
        autoComplete="off"
        value={texto}
        placeholder="Buscar cliente: nome, CPF/CNPJ, telefone ou placa   (Ctrl+K ou /)"
        onChange={(e) => { setTexto(e.target.value); setAberta(true) }}
        onFocus={() => setAberta(true)}
        onBlur={() => setAberta(false)}
        onKeyDown={aoTeclar}
        style={{ ...campoFiltro, width: '100%', paddingLeft: 42, background: '#fff' }}
      />
      {mostrar && (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label="Clientes encontrados"
          // mouseDown não pode tirar o foco do campo, senão a lista fecha antes do clique
          onMouseDown={(e) => e.preventDefault()}
          style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: 52, margin: 0, padding: 6, listStyle: 'none', background: '#fff', border: '1px solid #CFC7BB', borderRadius: 12, boxShadow: '0 8px 24px rgba(0,30,60,0.18)', maxHeight: 520, overflowY: 'auto' }}
        >
          {achados!.length === 0 && (
            <li role="option" aria-selected={false} aria-disabled="true" style={{ padding: '12px 14px', fontSize: 16, color: '#5B6672' }}>
              {erro ? 'Não foi possível buscar agora.' : `Nenhum cliente para “${t}”.`}
            </li>
          )}
          {achados!.map((r, i) => (
            <li
              key={r.id}
              id={`${id}-op-${i}`}
              role="option"
              aria-selected={i === ativo}
              onClick={() => abrir(i)}
              onMouseMove={() => { if (ativo !== i) setAtivo(i) }}
              style={{ minHeight: 48, padding: '6px 14px', borderRadius: 8, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'center', background: i === ativo ? '#EAF1F8' : 'transparent' }}
            >
              <span style={{ fontSize: 16, fontWeight: 700, color: '#004182' }}>{r.nome}</span>
              <span style={{ fontSize: 15, color: '#5B6672' }}>
                {[r.documento, r.produtos.map(rotuloProduto).join(', ')].filter(Boolean).join(' · ') || 'Sem seguro ativo'}
              </span>
            </li>
          ))}
          {linhaVerTodos && (
            <li
              id={`${id}-op-${achados!.length}`}
              role="option"
              aria-selected={ativo === achados!.length}
              onClick={() => abrir(achados!.length)}
              onMouseMove={() => { if (ativo !== achados!.length) setAtivo(achados!.length) }}
              style={{ minHeight: 48, padding: '6px 14px', borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', fontSize: 16, fontWeight: 600, color: '#004182', background: ativo === achados!.length ? '#EAF1F8' : 'transparent' }}
            >
              Ver todos os resultados em Clientes
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
