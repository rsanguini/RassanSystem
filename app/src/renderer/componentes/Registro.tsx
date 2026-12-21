import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { exibirDocumento, formatarPremio, lerPremio } from '@/shared/campos'
import { dataBR } from '@/shared/data'
import { somarUmAno } from '@/shared/dominio'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import { SEGURADORAS } from '@/shared/seguradoras'
import {
  PRODUTOS, type ContratoFicha, type DadosContratoFechado, type PdfEscolhido, type Produto, type ResultadoRegistro, type SugestaoCliente
} from '@/shared/tipos'
import { Botao } from './Botao'
import { limparErro } from './FormContrato'

// Peças comuns do registro rápido (cotação, renovação, sinistro e cancelamento): escolher cliente e contrato, "como está",
// PDFs, faixa verde "Registrado" e o painel. Botões e campos com 44–48 px e texto de 15–16 px.

export const campoRegistro: CSSProperties = {
  minHeight: 48, height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit',
  color: '#1B2733', background: '#fff', width: '100%', boxSizing: 'border-box'
}
export const rotuloRegistro: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
export const avisoRegistro: CSSProperties = { margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }
export const nomeProduto = (id: Produto) => PRODUTOS.find((p) => p.id === id)?.rotulo ?? id
export const contarPdfs = (n: number) => `${n} ${n === 1 ? 'PDF' : 'PDFs'}`

/** "Automóvel · Porto · ABC1D23 · vence 10/01/2027" */
export function descreverContrato(c: Pick<ContratoFicha, 'produto' | 'seguradora' | 'camposProduto' | 'fim'>): string {
  const detalhe = c.camposProduto.placa || c.camposProduto.operadora || ''
  return [nomeProduto(c.produto), c.seguradora, detalhe, `vence ${dataBR(c.fim)}`].filter(Boolean).join(' · ')
}

export type Faixa = { tipo: 'sucesso' | 'erro'; texto: string }

/** Faixa verde "Registrado: …" (ou vermelha de erro) e a lista de PDFs que falharam. */
export function FaixaRegistro({ faixa, falhas = [], ondeAnexar }: { faixa: Faixa | null; falhas?: ResultadoRegistro['falhas']; ondeAnexar?: string }) {
  return (
    <>
      {faixa && (
        <div
          role={faixa.tipo === 'sucesso' ? 'status' : 'alert'}
          style={{
            padding: '12px 16px', borderRadius: 12, fontSize: 16, fontWeight: 700,
            ...(faixa.tipo === 'sucesso'
              ? { background: '#E3F3E8', color: '#1E6B3A', border: '1px solid #1E6B3A' }
              : { background: '#FBE5E3', color: '#A4261C', border: '1px solid #A4261C' })
          }}
        >
          {faixa.texto}
        </div>
      )}
      {falhas.length > 0 && (
        <div role="alert" style={{ padding: '12px 16px', borderRadius: 12, fontSize: 15, background: '#FBE5E3', color: '#A4261C', border: '1px solid #A4261C' }}>
          <strong>
            {falhas.length === 1 ? '1 PDF não foi anexado' : `${falhas.length} PDFs não foram anexados`}
            . O registro ficou salvo{ondeAnexar ? `; anexe de novo ${ondeAnexar}` : ''}.
          </strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {falhas.map((f, i) => <li key={i}>{f.nome}: {f.motivo}</li>)}
          </ul>
        </div>
      )}
    </>
  )
}

/** Cartão do registro, aberto no topo da tela. Ctrl+Enter em qualquer campo chama `aoSalvar`. */
export function PainelRegistro({ titulo, dica, aoFechar, aoSalvar, children }: {
  titulo: string; dica?: string; aoFechar?: () => void; aoSalvar: () => void; children: ReactNode
}) {
  return (
    <form
      noValidate
      aria-label={titulo}
      onSubmit={(e) => { e.preventDefault(); aoSalvar() }}
      onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); aoSalvar() } }}
      style={{ background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16, border: '2px solid #004182', maxWidth: 720 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#004182' }}>{titulo}</h2>
        {aoFechar && <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>}
      </div>
      {dica && <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>{dica}</p>}
      {children}
    </form>
  )
}

/** "Como está": botões grandes de escolha única (radiogroup com setas, como rádio). */
export function OpcoesComo<T extends string>({ rotulo = 'Como está', valor, opcoes, aoMudar }: {
  rotulo?: string; valor: T; opcoes: { valor: T; rotulo: string }[]; aoMudar: (v: T) => void
}) {
  const nome = useId()
  return (
    <fieldset style={{ margin: 0, padding: 0, border: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <legend style={{ fontSize: 15, fontWeight: 600, color: '#1B2733', padding: 0, marginBottom: 6 }}>{rotulo}</legend>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {opcoes.map((o) => {
          const ativo = o.valor === valor
          return (
            <label
              key={o.valor}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '0 16px', borderRadius: 10, cursor: 'pointer',
                fontSize: 16, fontWeight: 600, border: '1px solid #004182', background: ativo ? '#004182' : '#fff', color: ativo ? '#fff' : '#004182'
              }}
            >
              <input type="radio" name={nome} value={o.valor} checked={ativo} onChange={() => aoMudar(o.valor)} style={{ width: 20, height: 20, margin: 0 }} />
              {o.rotulo}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** Escolher vários PDFs pela caixa de diálogo do main (o renderer só vê nome e código de uso único). */
export function EscolherPdfs({ id, arquivos, aoMudar, erro, rotulo = 'Anexar PDFs', aoErro }: {
  id?: string; arquivos: PdfEscolhido[]; aoMudar: (a: PdfEscolhido[]) => void; erro?: string; rotulo?: string; aoErro: (msg: string) => void
}) {
  async function anexar() {
    try {
      const novos = await window.api.escolherPdfs()
      if (novos.length > 0) aoMudar([...arquivos, ...novos])
    } catch (err) {
      aoErro(limparErro(err, 'Não foi possível escolher os arquivos.'))
    }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div>
        <Botao id={id} variante="secundario" style={{ minHeight: 48 }} onClick={() => void anexar()}>{rotulo}</Botao>
      </div>
      {arquivos.length > 0 && (
        <ul aria-label="PDFs escolhidos" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {arquivos.map((a, i) => (
            <li key={a.token + i} style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between', fontSize: 16, minHeight: 44 }}>
              <span style={{ overflowWrap: 'anywhere' }}>{a.nome}</span>
              <Botao variante="secundario" aria-label={`Remover ${a.nome}`} onClick={() => aoMudar(arquivos.filter((_, j) => j !== i))}>Remover</Botao>
            </li>
          ))}
        </ul>
      )}
      {erro && <p style={avisoRegistro}>{erro}</p>}
    </div>
  )
}

const detalheSugestao = (s: SugestaoCliente) =>
  [s.produto ? nomeProduto(s.produto) : '', s.documento ? exibirDocumento(s.documento) : ''].filter(Boolean).join(' · ')

/**
 * Busca de cliente já cadastrado pelo nome (fora da Lixeira), com lista enquanto digita. Setas escolhem, Enter confirma
 * (e chama `aoConfirmar` para passar ao próximo campo), Esc fecha a lista.
 */
export function EscolherCliente({ escolhido, aoEscolher, aoConfirmar, erro, entradaRef, rotulo = 'Cliente' }: {
  escolhido: SugestaoCliente | null
  aoEscolher: (c: SugestaoCliente | null) => void
  aoConfirmar?: () => void
  erro?: string
  entradaRef?: React.RefObject<HTMLInputElement | null>
  rotulo?: string
}) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [sugestoes, setSugestoes] = useState<SugestaoCliente[]>([])
  const [ativa, setAtiva] = useState(-1)
  const [buscou, setBuscou] = useState(false)
  const consulta = useRef(0)
  const interna = useRef<HTMLInputElement>(null)
  const ref = entradaRef ?? interna

  useEffect(() => { if (!escolhido) { setTexto(''); setSugestoes([]); setBuscou(false) } }, [escolhido])

  function digitar(t: string) {
    setTexto(t)
    setAtiva(-1)
    const meu = ++consulta.current
    if (t.trim().length < 2) { setSugestoes([]); setBuscou(false); return }
    Promise.resolve()
      .then(() => window.api.sugerirClientes(t))
      .then((r) => { if (meu === consulta.current) { setSugestoes(r.sugestoes); setBuscou(true); setAtiva(r.sugestoes.length > 0 ? 0 : -1) } })
      .catch(() => { if (meu === consulta.current) { setSugestoes([]); setBuscou(true) } })
  }

  function escolher(s: SugestaoCliente) {
    ++consulta.current
    setSugestoes([])
    setAtiva(-1)
    aoEscolher(s)
    aoConfirmar?.()
  }

  function teclas(e: KeyboardEvent<HTMLInputElement>) {
    const aberta = sugestoes.length > 0
    if (e.key === 'ArrowDown' && aberta) { e.preventDefault(); setAtiva((a) => Math.min(a + 1, sugestoes.length - 1)) }
    else if (e.key === 'ArrowUp' && aberta) { e.preventDefault(); setAtiva((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Escape' && aberta) { e.preventDefault(); setSugestoes([]); setAtiva(-1) }
    else if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || (e.key === 'Tab' && !e.shiftKey && aberta && ativa >= 0)) {
      if (aberta && ativa >= 0) { e.preventDefault(); escolher(sugestoes[ativa]) }
      else if (e.key === 'Enter') e.preventDefault()
    }
  }

  if (escolhido) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: '#1B2733' }}>{rotulo}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minHeight: 48 }}>
          <span role="note" style={{ fontSize: 16 }}>
            <strong>{escolhido.nome}</strong>
            {detalheSugestao(escolhido) ? <span style={{ color: '#5B6672' }}> · {detalheSugestao(escolhido)}</span> : null}
          </span>
          <Botao variante="secundario" onClick={() => { aoEscolher(null); setTimeout(() => ref.current?.focus(), 0) }}>Trocar cliente</Botao>
        </div>
      </div>
    )
  }

  const idLista = `${id}-lista`
  const mostrar = sugestoes.length > 0
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor={`${id}-busca`} style={{ fontSize: 15, fontWeight: 600, color: '#1B2733' }}>{rotulo}</label>
      <input
        id={`${id}-busca`}
        ref={ref}
        role="combobox"
        aria-expanded={mostrar}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-activedescendant={mostrar && ativa >= 0 ? `${id}-op-${ativa}` : undefined}
        aria-invalid={Boolean(erro)}
        autoComplete="off"
        placeholder="Digite o nome do cliente"
        value={texto}
        onChange={(e) => digitar(e.target.value)}
        onKeyDown={teclas}
        style={{ ...campoRegistro, borderColor: erro ? '#A4261C' : '#CFC7BB' }}
      />
      {erro && <p style={avisoRegistro}>{erro}</p>}
      {mostrar && (
        <ul id={idLista} role="listbox" aria-label="Clientes encontrados" style={{ listStyle: 'none', margin: 0, padding: 4, border: '1px solid #CFC7BB', borderRadius: 10, background: '#fff', display: 'flex', flexDirection: 'column' }}>
          {sugestoes.map((s, i) => (
            <li
              key={s.id}
              id={`${id}-op-${i}`}
              role="option"
              aria-selected={i === ativa}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(s)}
              style={{ minHeight: 44, padding: '6px 12px', borderRadius: 8, fontSize: 16, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'center', background: i === ativa ? '#EEF3F9' : 'transparent', color: '#1B2733' }}
            >
              <strong>{s.nome}</strong>
              {detalheSugestao(s) && <span style={{ fontSize: 15, color: '#5B6672' }}>{detalheSugestao(s)}</span>}
            </li>
          ))}
        </ul>
      )}
      {buscou && !mostrar && texto.trim().length >= 2 && (
        <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>Nenhum cliente com esse nome.</p>
      )}
    </div>
  )
}

/**
 * Seguros do cliente escolhido, para marcar um. Escolhe sozinho quando só há um contrato ativo que serve.
 * `serve` diz quais contratos podem ser escolhidos (ex.: só ativos para renovar ou cancelar).
 */
export function EscolherContrato({ clienteId, hoje, escolhido, aoEscolher, serve = () => true, erro, vazio = 'Este cliente não tem seguro para escolher.' }: {
  clienteId: number
  hoje: string
  escolhido: ContratoFicha | null
  aoEscolher: (c: ContratoFicha | null) => void
  serve?: (c: ContratoFicha) => boolean
  erro?: string
  vazio?: string
}) {
  const [lista, setLista] = useState<ContratoFicha[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const nome = useId()
  const serveRef = useRef(serve)
  serveRef.current = serve
  const aoEscolherRef = useRef(aoEscolher)
  aoEscolherRef.current = aoEscolher

  useEffect(() => {
    let ativo = true
    setLista(null); setFalhou(false)
    window.api.listarContratos(clienteId, hoje)
      .then((r) => {
        if (!ativo) return
        const validos = r.filter((c) => serveRef.current(c))
        setLista(validos)
        const ativos = validos.filter((c) => c.situacao === 'ativo')
        aoEscolherRef.current(validos.length === 1 ? validos[0] : ativos.length === 1 ? ativos[0] : null)
      })
      .catch(() => { if (ativo) { setLista([]); setFalhou(true) } })
    return () => { ativo = false }
  }, [clienteId, hoje])

  if (lista === null) return <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>Carregando os seguros…</p>
  if (falhou) return <p role="alert" style={avisoRegistro}>Não foi possível carregar os seguros do cliente.</p>
  if (lista.length === 0) return <p style={{ margin: 0, fontSize: 15, color: '#7A4B00', fontWeight: 600 }}>{vazio}</p>
  return (
    <fieldset style={{ margin: 0, padding: 0, border: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <legend style={{ fontSize: 15, fontWeight: 600, color: '#1B2733', padding: 0, marginBottom: 6 }}>Seguro</legend>
      {lista.map((c) => {
        const marcado = escolhido?.id === c.id
        return (
          <label
            key={c.id}
            style={{
              display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '4px 12px', borderRadius: 10, cursor: 'pointer', fontSize: 16,
              border: `1px solid ${marcado ? '#004182' : '#E5DFD6'}`, background: marcado ? '#EEF3F9' : '#fff'
            }}
          >
            <input type="radio" name={nome} checked={marcado} onChange={() => aoEscolher(c)} style={{ width: 20, height: 20, margin: 0 }} />
            <span>
              {descreverContrato(c)}
              {c.situacao === 'cancelado' && <span style={{ marginLeft: 8, color: '#A4261C', fontWeight: 700 }}>(cancelado)</span>}
              {c.cancelamentoSolicitadoEm && <span style={{ marginLeft: 8, color: '#7A4B00', fontWeight: 700 }}>(cancelamento solicitado)</span>}
            </span>
          </label>
        )
      })}
      {erro && <p style={avisoRegistro}>{erro}</p>}
    </fieldset>
  )
}

// ---- Contrato fechado (cotação "Já fechada" e botão "Fechou") ----
export interface EstadoContratoFechado {
  seguradora: string
  inicio: string
  fim: string
  premio: string
  apolice: string
  extras: Record<string, string>
}

export const contratoFechadoInicial = (hoje: string, seguradora = ''): EstadoContratoFechado => ({
  seguradora, inicio: hoje, fim: somarUmAno(hoje), premio: '', apolice: '', extras: {}
})

/** Campos do produto que aparecem no fechamento rápido: os obrigatórios e a placa (organiza a pasta do carro). */
const camposRapidos = (produto: Produto) => CAMPOS_PRODUTO[produto].filter((c) => c.obrigatorio || c.chave === 'placa')

/** Problemas do contrato fechado (vazio = pode salvar) e os dados para o main. */
export function lerContratoFechado(e: EstadoContratoFechado, produto: Produto): { problemas: string[]; dados: DadosContratoFechado } {
  const problemas: string[] = []
  if (!e.seguradora.trim()) problemas.push('Informe a seguradora.')
  if (!e.fim) problemas.push('Informe o fim da vigência.')
  if (e.inicio && e.fim && e.inicio > e.fim) problemas.push('O início da vigência não pode ser depois do fim.')
  const premio = lerPremio(e.premio)
  if (premio !== undefined && (!Number.isFinite(premio) || premio < 0)) problemas.push('Prêmio: informe um valor de zero ou mais.')
  for (const c of camposRapidos(produto)) if (c.obrigatorio && !(e.extras[c.chave] ?? '').trim()) problemas.push(`Informe: ${c.rotulo}.`)
  const camposProduto = Object.fromEntries(Object.entries(e.extras).filter(([k, v]) => v.trim() && camposRapidos(produto).some((c) => c.chave === k)))
  return {
    problemas,
    dados: {
      seguradora: e.seguradora.trim(), fim: e.fim, ...(e.inicio ? { inicio: e.inicio } : {}), ...(premio !== undefined ? { premio } : {}),
      ...(e.apolice.trim() ? { numeroApolice: e.apolice.trim() } : {}), ...(Object.keys(camposProduto).length ? { camposProduto } : {})
    }
  }
}

export function CamposContratoFechado({ produto, estado, aoMudar }: { produto: Produto; estado: EstadoContratoFechado; aoMudar: (e: EstadoContratoFechado) => void }) {
  const id = useId()
  const mudar = (parte: Partial<EstadoContratoFechado>) => aoMudar({ ...estado, ...parte })
  return (
    <fieldset style={{ margin: 0, padding: 16, border: '1px solid #E5DFD6', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <legend style={{ fontSize: 15, fontWeight: 700, color: '#004182', padding: '0 6px' }}>Contrato fechado ({nomeProduto(produto)})</legend>
      <label style={rotuloRegistro}>
        Seguradora
        <input list={`${id}-seg`} value={estado.seguradora} onChange={(e) => mudar({ seguradora: e.target.value })} style={campoRegistro} />
        <datalist id={`${id}-seg`}>{SEGURADORAS.map((s) => <option key={s} value={s} />)}</datalist>
      </label>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Início da vigência
          <input type="date" value={estado.inicio} onChange={(e) => mudar({ inicio: e.target.value })} style={campoRegistro} />
        </label>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Fim da vigência
          <input type="date" value={estado.fim} onChange={(e) => mudar({ fim: e.target.value })} style={campoRegistro} />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Prêmio (R$, opcional)
          <input
            inputMode="decimal" value={estado.premio}
            onChange={(e) => mudar({ premio: e.target.value })}
            onBlur={() => { const n = lerPremio(estado.premio); if (n !== undefined && Number.isFinite(n) && n >= 0) mudar({ premio: formatarPremio(n) }) }}
            style={campoRegistro}
          />
        </label>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Número da apólice (opcional)
          <input value={estado.apolice} onChange={(e) => mudar({ apolice: e.target.value })} style={campoRegistro} />
        </label>
      </div>
      {camposRapidos(produto).map((c) => (
        <label key={c.chave} style={rotuloRegistro}>
          {c.obrigatorio ? c.rotulo : `${c.rotulo} (opcional)`}
          <input
            type={c.tipo === 'data' ? 'date' : 'text'}
            value={estado.extras[c.chave] ?? ''}
            onChange={(e) => mudar({ extras: { ...estado.extras, [c.chave]: e.target.value } })}
            style={campoRegistro}
          />
        </label>
      ))}
    </fieldset>
  )
}
