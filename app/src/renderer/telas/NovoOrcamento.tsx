import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { exibirDocumento } from '@/shared/campos'
import { SEGURADORAS } from '@/shared/seguradoras'
import {
  ORIGENS_COTACAO, PRODUTOS, type NovoOrcamentoRapido, type OrigemCotacao, type PdfEscolhido, type Produto, type SugestaoCliente
} from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { limparErro } from '../componentes/FormContrato'
import { useHoje } from '../useHoje'

const campo: CSSProperties = {
  minHeight: 48, height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit',
  color: '#1B2733', background: '#fff', width: '100%', boxSizing: 'border-box'
}
const rotulo: CSSProperties = { fontSize: 15, fontWeight: 600, color: '#1B2733' }
const aviso: CSSProperties = { margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }
const nomeProduto = (id: Produto) => PRODUTOS.find((p) => p.id === id)?.rotulo ?? id
const pdfs = (n: number) => `${n} ${n === 1 ? 'PDF' : 'PDFs'}`

/** "Automóvel · CPF 529.982.247-25": o que distingue clientes de mesmo nome. */
function detalhe(s: SugestaoCliente): string {
  return [s.produto ? nomeProduto(s.produto) : '', s.documento ? exibirDocumento(s.documento) : ''].filter(Boolean).join(' · ')
}

export interface NovoOrcamentoProps {
  /** abre a ficha do cliente do último orçamento salvo */
  aoAbrirCliente?: (id: number) => void
}

type Faixa = { tipo: 'sucesso' | 'erro'; texto: string }

export function NovoOrcamento({ aoAbrirCliente }: NovoOrcamentoProps = {}) {
  const hoje = useHoje()
  const [nome, setNome] = useState('')
  /** cliente existente escolhido na lista (vale mais que o texto do nome) */
  const [escolhido, setEscolhido] = useState<SugestaoCliente | null>(null)
  const [sugestoes, setSugestoes] = useState<SugestaoCliente[]>([])
  const [naLixeira, setNaLixeira] = useState(false)
  const [listaAberta, setListaAberta] = useState(false)
  const [ativa, setAtiva] = useState(-1)
  /** resposta do homônimo: 'outro' ou 'usar:<id>' ('' = o primeiro existente) */
  const [resposta, setResposta] = useState('')
  const [produto, setProduto] = useState<Produto | ''>('')
  const [seguradora, setSeguradora] = useState('')
  const [origem, setOrigem] = useState<OrigemCotacao>('whatsapp')
  const [arquivos, setArquivos] = useState<PdfEscolhido[]>([])
  const [erros, setErros] = useState<{ nome?: string; produto?: string; pdfs?: string }>({})
  const [faixa, setFaixa] = useState<Faixa | null>(null)
  const [falhas, setFalhas] = useState<{ nome: string; motivo: string }[]>([])
  const [ultimo, setUltimo] = useState<{ id: number; nome: string; produto: Produto } | null>(null)
  const [salvando, setSalvando] = useState(false)

  const refNome = useRef<HTMLInputElement>(null)
  const refProduto = useRef<HTMLSelectElement>(null)
  const consulta = useRef(0)
  const salvandoRef = useRef(false)
  const id = useId()
  const idLista = `${id}-lista`

  useEffect(() => { refNome.current?.focus() }, [])

  function consultar(texto: string): Promise<SugestaoCliente[]> {
    const meu = ++consulta.current
    if (texto.trim().length < 2) {
      setSugestoes([]); setNaLixeira(false)
      return Promise.resolve([])
    }
    return Promise.resolve()
      .then(() => window.api.sugerirClientes(texto))
      .then((r) => {
        if (meu !== consulta.current) return r.sugestoes
        setSugestoes(r.sugestoes); setNaLixeira(r.naLixeira)
        return r.sugestoes
      })
      .catch(() => {
        // a lista é só ajuda: sem ela o nome continua valendo
        if (meu === consulta.current) { setSugestoes([]); setNaLixeira(false) }
        return []
      })
  }

  function digitar(texto: string) {
    setNome(texto)
    setEscolhido(null)
    setResposta('')
    setAtiva(-1)
    setListaAberta(true)
    setErros((e) => ({ ...e, nome: undefined }))
    void consultar(texto)
  }

  function escolher(s: SugestaoCliente) {
    ++consulta.current
    setEscolhido(s)
    setNome(s.nome)
    setListaAberta(false)
    setAtiva(-1)
    setSugestoes([]); setNaLixeira(false)
    setErros((e) => ({ ...e, nome: undefined }))
    refProduto.current?.focus()
  }

  function teclasNome(e: KeyboardEvent<HTMLInputElement>) {
    const aberta = listaAberta && !escolhido && sugestoes.length > 0 && !sugestoes.every((s) => s.exato)
    if (e.key === 'ArrowDown' && aberta) { e.preventDefault(); setAtiva((a) => Math.min(a + 1, sugestoes.length - 1)) }
    else if (e.key === 'ArrowUp' && aberta) { e.preventDefault(); setAtiva((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Escape' && aberta) { e.preventDefault(); setListaAberta(false); setAtiva(-1) }
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (aberta && ativa >= 0) escolher(sugestoes[ativa])
      else refProduto.current?.focus()
    }
  }

  const exatos = escolhido ? [] : sugestoes.filter((s) => s.exato)
  const alvoExistente = exatos.find((s) => resposta === `usar:${s.id}`) ?? exatos[0]
  // só homônimos exatos: a pergunta abaixo já resolve, a lista seria repetição
  const mostrarLista = listaAberta && !escolhido && sugestoes.length > 0 && !sugestoes.every((s) => s.exato)

  async function salvar() {
    if (salvandoRef.current) return
    const e: typeof erros = {}
    if (!nome.trim()) e.nome = 'Informe o nome'
    if (!produto) e.produto = 'Escolha o produto'
    if (arquivos.length === 0) e.pdfs = 'Anexe pelo menos um PDF'
    setErros(e)
    if (e.nome) return void refNome.current?.focus()
    if (e.produto) return void refProduto.current?.focus()
    if (e.pdfs) return void document.getElementById(`${id}-anexar`)?.focus()

    salvandoRef.current = true
    setSalvando(true)
    setFaixa(null); setFalhas([])
    try {
      // confere os homônimos na hora de salvar (a lista pode não ter chegado ainda)
      let existente = escolhido
      let criarOutro = false
      if (!existente) {
        const agora = (await consultar(nome)).filter((s) => s.exato)
        if (agora.length > 0) {
          if (resposta === 'outro') criarOutro = true
          else existente = agora.find((s) => resposta === `usar:${s.id}`) ?? agora[0]
        }
      }
      const dados: NovoOrcamentoRapido = {
        ...(existente ? { clienteId: existente.id } : { nome: nome.trim(), ...(criarOutro ? { criarOutro: true } : {}) }),
        produto: produto as Produto, seguradora, origem, pdfs: arquivos.map((a) => a.token)
      }
      const r = await window.api.criarOrcamentoRapido(dados, hoje)
      setFaixa({ tipo: 'sucesso', texto: `Orçamento salvo: ${r.clienteNome} · ${nomeProduto(r.produto)} · ${pdfs(r.anexados)}` })
      setFalhas(r.falhas)
      setUltimo({ id: r.clienteId, nome: r.clienteNome, produto: r.produto })
      // tela limpa para o próximo cliente
      ++consulta.current
      setNome(''); setEscolhido(null); setSugestoes([]); setNaLixeira(false); setListaAberta(false); setAtiva(-1); setResposta('')
      setProduto(''); setSeguradora(''); setOrigem('whatsapp'); setArquivos([]); setErros({})
      refNome.current?.focus()
    } catch (err) {
      setFaixa({ tipo: 'erro', texto: limparErro(err, 'Não foi possível salvar o orçamento.') })
      void consultar(nome)
    } finally {
      salvandoRef.current = false
      setSalvando(false)
    }
  }

  async function anexar() {
    setFaixa((f) => (f?.tipo === 'erro' ? null : f))
    try {
      const novos = await window.api.escolherPdfs()
      if (novos.length === 0) return
      setArquivos((a) => [...a, ...novos])
      setErros((x) => ({ ...x, pdfs: undefined }))
    } catch (err) {
      setFaixa({ tipo: 'erro', texto: limparErro(err, 'Não foi possível escolher os arquivos.') })
    }
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 640 }}>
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
            . O orçamento ficou salvo; anexe de novo em Cotações.
          </strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {falhas.map((f, i) => <li key={i}>{f.nome}: {f.motivo}</li>)}
          </ul>
        </div>
      )}

      <form
        noValidate
        aria-label="Novo orçamento"
        onSubmit={(e) => { e.preventDefault(); void salvar() }}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void salvar() } }}
        style={{ background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16, border: '1px solid #E5DFD6' }}
      >
        <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>Nome, produto e PDF. O resto é opcional. Ctrl+Enter salva.</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, position: 'relative' }}>
          <label htmlFor={`${id}-nome`} style={rotulo}>Nome do cliente</label>
          <input
            id={`${id}-nome`}
            ref={refNome}
            role="combobox"
            aria-expanded={mostrarLista}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={mostrarLista && ativa >= 0 ? `${id}-op-${ativa}` : undefined}
            aria-invalid={Boolean(erros.nome)}
            aria-describedby={erros.nome ? `${id}-erro-nome` : undefined}
            autoComplete="off"
            value={nome}
            onChange={(e) => digitar(e.target.value)}
            onKeyDown={teclasNome}
            style={{ ...campo, borderColor: erros.nome ? '#A4261C' : '#CFC7BB' }}
          />
          {erros.nome && <p id={`${id}-erro-nome`} style={aviso}>{erros.nome}</p>}
          {mostrarLista && (
            <ul
              id={idLista}
              role="listbox"
              aria-label="Clientes encontrados"
              style={{ listStyle: 'none', margin: 0, padding: 4, border: '1px solid #CFC7BB', borderRadius: 10, background: '#fff', display: 'flex', flexDirection: 'column' }}
            >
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
                  {detalhe(s) && <span style={{ fontSize: 15, color: '#5B6672' }}>{detalhe(s)}</span>}
                </li>
              ))}
            </ul>
          )}
          {escolhido && (
            <p role="note" style={{ margin: 0, fontSize: 15, color: '#1E6B3A', fontWeight: 600 }}>
              Cliente existente{detalhe(escolhido) ? ` (${detalhe(escolhido)})` : ''}. Digite de novo para trocar.
            </p>
          )}
          {naLixeira && (
            <p role="note" style={{ margin: 0, fontSize: 15, color: '#7A4B00' }}>
              Há um cliente com este nome na Lixeira. Ele não será reutilizado: um cliente novo será criado.
            </p>
          )}
        </div>

        {exatos.length > 0 && (
          <fieldset
            aria-label="Já existe cliente com este nome"
            style={{ margin: 0, padding: '12px 16px', border: '1px solid #A88E71', borderRadius: 10, background: '#FBF8F3', display: 'flex', flexDirection: 'column', gap: 4 }}
          >
            <legend style={{ fontSize: 15, fontWeight: 700, color: '#7A4B00', padding: '0 6px' }}>Já existe cliente com este nome</legend>
            {exatos.map((s) => (
              <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 16 }}>
                <input
                  type="radio" name={`${id}-resposta`} style={{ width: 22, height: 22 }}
                  checked={alvoExistente?.id === s.id && resposta !== 'outro'}
                  onChange={() => setResposta(`usar:${s.id}`)}
                />
                <span>
                  <strong>Usar o existente</strong>
                  {detalhe(s) ? ` — ${detalhe(s)}` : ' — sem produto nem CPF cadastrados'}
                </span>
              </label>
            ))}
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 16 }}>
              <input
                type="radio" name={`${id}-resposta`} style={{ width: 22, height: 22 }}
                checked={resposta === 'outro'} onChange={() => setResposta('outro')}
              />
              <span>Criar outro com o mesmo nome</span>
            </label>
          </fieldset>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor={`${id}-produto`} style={rotulo}>Produto</label>
          <select
            id={`${id}-produto`}
            ref={refProduto}
            value={produto}
            aria-invalid={Boolean(erros.produto)}
            aria-describedby={erros.produto ? `${id}-erro-produto` : undefined}
            onChange={(e) => { setProduto(e.target.value as Produto | ''); setErros((x) => ({ ...x, produto: undefined })) }}
            style={{ ...campo, borderColor: erros.produto ? '#A4261C' : '#CFC7BB' }}
          >
            <option value="">Selecione o produto</option>
            {PRODUTOS.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
          </select>
          {erros.produto && <p id={`${id}-erro-produto`} style={aviso}>{erros.produto}</p>}
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor={`${id}-seguradora`} style={rotulo}>Seguradora (opcional)</label>
            <select id={`${id}-seguradora`} value={seguradora} onChange={(e) => setSeguradora(e.target.value)} style={campo}>
              <option value="">Sem seguradora</option>
              {SEGURADORAS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 160px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor={`${id}-origem`} style={rotulo}>Como chegou</label>
            <select id={`${id}-origem`} value={origem} onChange={(e) => setOrigem(e.target.value as OrigemCotacao)} style={campo}>
              {(Object.keys(ORIGENS_COTACAO) as OrigemCotacao[]).map((o) => <option key={o} value={o}>{ORIGENS_COTACAO[o]}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div>
            <Botao id={`${id}-anexar`} variante="secundario" style={{ minHeight: 48 }} onClick={() => void anexar()}>Anexar PDFs</Botao>
          </div>
          {arquivos.length > 0 && (
            <ul aria-label="PDFs escolhidos" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {arquivos.map((a, i) => (
                <li key={a.token + i} style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between', fontSize: 16, minHeight: 44 }}>
                  <span style={{ overflowWrap: 'anywhere' }}>{a.nome}</span>
                  <Botao
                    variante="secundario" aria-label={`Remover ${a.nome}`}
                    onClick={() => setArquivos((l) => l.filter((_, j) => j !== i))}
                  >
                    Remover
                  </Botao>
                </li>
              ))}
            </ul>
          )}
          {erros.pdfs && <p style={aviso}>{erros.pdfs}</p>}
        </div>

        <Botao type="submit" disabled={salvando} style={{ minHeight: 48, height: 48, width: '100%', fontSize: 16 }}>Salvar orçamento</Botao>
      </form>

      {ultimo && (
        <p style={{ margin: 0, fontSize: 15, color: '#5B6672', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>Último salvo: {ultimo.nome} · {nomeProduto(ultimo.produto)}</span>
          {aoAbrirCliente && (
            <button
              type="button"
              onClick={() => aoAbrirCliente(ultimo.id)}
              style={{ minHeight: 44, padding: '0 8px', background: 'none', border: 0, color: '#004182', fontSize: 15, fontWeight: 700, fontFamily: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
            >
              Abrir cliente
            </button>
          )}
        </p>
      )}
    </section>
  )
}
