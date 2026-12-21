import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { exibirDocumento } from '@/shared/campos'
import { dataBR } from '@/shared/data'
import { DIAS_RETORNO_PADRAO, somarDias } from '@/shared/dominio'
import { SEGURADORAS } from '@/shared/seguradoras'
import {
  ORIGENS_COTACAO, PRODUTOS, type ComoCotacao, type OrigemCotacao, type PdfEscolhido, type Produto, type RegistroCotacao,
  type SugestaoCliente
} from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'
import { limparErro } from '../componentes/FormContrato'
import {
  CamposContratoFechado, contratoFechadoInicial, EscolherCliente, lerContratoFechado, OpcoesComo, type EstadoContratoFechado
} from '../componentes/Registro'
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
  /** dentro da tela Cotações: chamado depois de cada registro (para recarregar o quadro) */
  aoRegistrar?: () => void
  /** dentro da tela Cotações: botão "Fechar" do painel */
  aoFechar?: () => void
}

type Faixa = { tipo: 'sucesso' | 'erro'; texto: string }
type ModoCliente = 'novo' | 'existente'
const COMO: { valor: ComoCotacao; rotulo: string }[] = [
  { valor: 'aberta', rotulo: 'Em aberto' }, { valor: 'fechada', rotulo: 'Já fechada' }, { valor: 'perdida', rotulo: 'Perdida' }
]
const COMO_FAIXA: Record<ComoCotacao, string> = { aberta: 'em aberto', fechada: 'fechada, contrato criado', perdida: 'perdida' }

/**
 * Registrar cotação (tela "Novo orçamento" e painel de Cotações). Cliente novo (nome, contato opcional) ou já cadastrado;
 * "Como está": em aberto (padrão, já enviada ao cliente, com data de retorno), já fechada (contrato + PDF) ou perdida (motivo).
 */
export function NovoOrcamento({ aoAbrirCliente, aoRegistrar, aoFechar }: NovoOrcamentoProps = {}) {
  const hoje = useHoje()
  const [modoCliente, setModoCliente] = useState<ModoCliente>('novo')
  const [existente, setExistente] = useState<SugestaoCliente | null>(null)
  const [contato, setContato] = useState('')
  const [como, setComo] = useState<ComoCotacao>('aberta')
  const [retorno, setRetorno] = useState(() => somarDias(hoje, DIAS_RETORNO_PADRAO))
  const [fechado, setFechado] = useState<EstadoContratoFechado>(() => contratoFechadoInicial(hoje))
  const [motivo, setMotivo] = useState('')
  const [confirmarPerda, setConfirmarPerda] = useState(false)
  const refBusca = useRef<HTMLInputElement>(null)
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
  const [erros, setErros] = useState<{ nome?: string; produto?: string; pdfs?: string; contrato?: string; motivo?: string }>({})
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
      else (document.getElementById(`${id}-contato`) ?? refProduto.current)?.focus()
    }
  }

  const exatos = escolhido ? [] : sugestoes.filter((s) => s.exato)
  const alvoExistente = exatos.find((s) => resposta === `usar:${s.id}`) ?? exatos[0]
  // só homônimos exatos: a pergunta abaixo já resolve, a lista seria repetição
  const mostrarLista = listaAberta && !escolhido && sugestoes.length > 0 && !sugestoes.every((s) => s.exato)

  /** Confere o formulário; perdida pede confirmação antes de gravar. */
  function salvar(confirmado = false) {
    if (salvandoRef.current) return
    const e: typeof erros = {}
    if (modoCliente === 'novo' && !nome.trim()) e.nome = 'Informe o nome'
    if (modoCliente === 'existente' && !existente) e.nome = 'Escolha o cliente'
    if (!produto) e.produto = 'Escolha o produto'
    if (como === 'fechada') {
      if (arquivos.length === 0) e.pdfs = 'Cotação fechada: anexe o PDF'
      const p = produto ? lerContratoFechado(fechado, produto).problemas : []
      if (p.length) e.contrato = p.join(' ')
    }
    if (como === 'perdida' && !motivo.trim()) e.motivo = 'Informe o motivo da perda'
    setErros(e)
    if (e.nome) return void (modoCliente === 'novo' ? refNome.current : refBusca.current)?.focus()
    if (e.produto) return void refProduto.current?.focus()
    if (e.contrato) return void document.getElementById(`${id}-contrato`)?.querySelector<HTMLElement>('input')?.focus()
    if (e.motivo) return void document.getElementById(`${id}-motivo`)?.focus()
    if (e.pdfs) return void document.getElementById(`${id}-anexar`)?.focus()
    if (como === 'perdida' && !confirmado) return setConfirmarPerda(true)
    void enviar()
  }

  async function enviar() {
    if (salvandoRef.current) return
    salvandoRef.current = true
    setSalvando(true)
    setFaixa(null); setFalhas([])
    try {
      // confere os homônimos na hora de salvar (a lista pode não ter chegado ainda)
      let usar: SugestaoCliente | null = modoCliente === 'existente' ? existente : escolhido
      let criarOutro = false
      if (modoCliente === 'novo' && !usar) {
        const agora = (await consultar(nome)).filter((s) => s.exato)
        if (agora.length > 0) {
          if (resposta === 'outro') criarOutro = true
          else usar = agora.find((s) => resposta === `usar:${s.id}`) ?? agora[0]
        }
      }
      const prod = produto as Produto
      const dados: RegistroCotacao = {
        ...(usar
          ? { clienteId: usar.id }
          : { nome: nome.trim(), ...(contato.trim() ? { contato: contato.trim() } : {}), ...(criarOutro ? { criarOutro: true } : {}) }),
        produto: prod, origem, como,
        ...(como !== 'fechada' && seguradora ? { seguradora } : {}),
        ...(como === 'aberta' && retorno ? { retornarEm: retorno } : {}),
        ...(como === 'fechada' ? { contrato: lerContratoFechado(fechado, prod).dados } : {}),
        ...(como === 'perdida' ? { motivo: motivo.trim() } : {}),
        pdfs: arquivos.map((a) => a.token)
      }
      const r = await window.api.registrarCotacao(dados, hoje)
      const detalhe = como === 'aberta' && retorno ? `${COMO_FAIXA.aberta}, retorno ${dataBR(retorno)}` : COMO_FAIXA[como]
      setFaixa({ tipo: 'sucesso', texto: `Registrado: ${r.clienteNome} · ${nomeProduto(prod)} · ${detalhe} · ${pdfs(r.anexados)}` })
      setFalhas(r.falhas)
      setUltimo({ id: r.clienteId, nome: r.clienteNome, produto: prod })
      // tela limpa para o próximo cliente
      ++consulta.current
      setNome(''); setEscolhido(null); setSugestoes([]); setNaLixeira(false); setListaAberta(false); setAtiva(-1); setResposta('')
      setExistente(null); setContato(''); setComo('aberta'); setRetorno(somarDias(hoje, DIAS_RETORNO_PADRAO))
      setFechado(contratoFechadoInicial(hoje)); setMotivo('')
      setProduto(''); setSeguradora(''); setOrigem('whatsapp'); setArquivos([]); setErros({})
      aoRegistrar?.()
      setTimeout(() => (modoCliente === 'novo' ? refNome.current : refBusca.current)?.focus(), 0)
    } catch (err) {
      setFaixa({ tipo: 'erro', texto: limparErro(err, 'Não foi possível registrar a cotação.') })
      if (modoCliente === 'novo') void consultar(nome)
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
            . A cotação ficou registrada; anexe de novo em Cotações.
          </strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {falhas.map((f, i) => <li key={i}>{f.nome}: {f.motivo}</li>)}
          </ul>
        </div>
      )}

      <form
        noValidate
        aria-label="Registrar cotação"
        onSubmit={(e) => { e.preventDefault(); salvar() }}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); salvar() } }}
        style={{ background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16, border: aoFechar ? '2px solid #004182' : '1px solid #E5DFD6' }}
      >
        {aoFechar && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#004182' }}>Registrar cotação</h2>
            <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
          </div>
        )}
        <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>
          A cotação já foi enviada ao cliente? Registre aqui: cliente, produto e como está. Ctrl+Enter salva.
        </p>

        <OpcoesComo<ModoCliente>
          rotulo="Cliente"
          valor={modoCliente}
          opcoes={[{ valor: 'novo', rotulo: 'Cliente novo' }, { valor: 'existente', rotulo: 'Cliente já cadastrado' }]}
          aoMudar={(m) => {
            setModoCliente(m); setErros((x) => ({ ...x, nome: undefined }))
            setTimeout(() => (m === 'novo' ? refNome.current : refBusca.current)?.focus(), 0)
          }}
        />

        {modoCliente === 'existente' ? (
          <EscolherCliente
            rotulo="Buscar cliente cadastrado"
            escolhido={existente}
            aoEscolher={(c) => { setExistente(c); setErros((x) => ({ ...x, nome: undefined })); if (c?.produto && !produto) setProduto(c.produto) }}
            aoConfirmar={() => setTimeout(() => refProduto.current?.focus(), 0)}
            erro={erros.nome}
            entradaRef={refBusca}
          />
        ) : (
        <>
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

        {!escolhido && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor={`${id}-contato`} style={rotulo}>Contato (opcional)</label>
            <input
              id={`${id}-contato`}
              placeholder="Telefone ou e-mail"
              value={contato}
              onChange={(e) => setContato(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); refProduto.current?.focus() } }}
              style={campo}
            />
          </div>
        )}
        </>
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
          {como !== 'fechada' && (
            <div style={{ flex: '2 1 240px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor={`${id}-seguradora`} style={rotulo}>Seguradora (opcional)</label>
              <select id={`${id}-seguradora`} value={seguradora} onChange={(e) => setSeguradora(e.target.value)} style={campo}>
                <option value="">Sem seguradora</option>
                {SEGURADORAS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}
          <div style={{ flex: '1 1 160px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor={`${id}-origem`} style={rotulo}>Como chegou</label>
            <select id={`${id}-origem`} value={origem} onChange={(e) => setOrigem(e.target.value as OrigemCotacao)} style={campo}>
              {(Object.keys(ORIGENS_COTACAO) as OrigemCotacao[]).map((o) => <option key={o} value={o}>{ORIGENS_COTACAO[o]}</option>)}
            </select>
          </div>
        </div>

        <OpcoesComo<ComoCotacao>
          valor={como}
          opcoes={COMO}
          aoMudar={(c) => {
            setComo(c); setErros((x) => ({ ...x, contrato: undefined, motivo: undefined, pdfs: undefined }))
            if (c === 'fechada' && !fechado.seguradora && seguradora) setFechado((f) => ({ ...f, seguradora }))
          }}
        />
        {como === 'aberta' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 260 }}>
            <label htmlFor={`${id}-retorno`} style={rotulo}>Retornar ao cliente em</label>
            <input id={`${id}-retorno`} type="date" value={retorno} onChange={(e) => setRetorno(e.target.value)} style={campo} />
          </div>
        )}
        {como === 'fechada' && (
          <div id={`${id}-contrato`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {produto
              ? <CamposContratoFechado produto={produto} estado={fechado} aoMudar={(f) => { setFechado(f); setErros((x) => ({ ...x, contrato: undefined })) }} />
              : <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>Escolha o produto para preencher o contrato.</p>}
            {erros.contrato && <p role="alert" style={aviso}>{erros.contrato}</p>}
          </div>
        )}
        {como === 'perdida' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor={`${id}-motivo`} style={rotulo}>Motivo da perda</label>
            <textarea
              id={`${id}-motivo`} rows={2} value={motivo}
              aria-invalid={Boolean(erros.motivo)}
              onChange={(e) => { setMotivo(e.target.value); setErros((x) => ({ ...x, motivo: undefined })) }}
              style={{ ...campo, height: 'auto', minHeight: 72, padding: 12, resize: 'vertical' }}
            />
            {erros.motivo && <p style={aviso}>{erros.motivo}</p>}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 15, color: '#5B6672' }}>{como === 'fechada' ? 'PDF da cotação fechada (obrigatório)' : 'PDF enviado ao cliente (opcional)'}</span>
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

        <Botao type="submit" disabled={salvando} style={{ minHeight: 48, height: 48, width: '100%', fontSize: 16 }}>Registrar cotação</Botao>
      </form>

      {confirmarPerda && (
        <Confirmar
          aberto
          titulo="Registrar como perdida?"
          mensagem={`A cotação de ${modoCliente === 'existente' ? existente?.nome ?? '' : nome.trim()} (${produto ? nomeProduto(produto) : ''}) vai direto para "Perdidas".`}
          rotuloConfirmar="Sim, registrar perdida"
          aoConfirmar={() => { setConfirmarPerda(false); salvar(true) }}
          aoCancelar={() => setConfirmarPerda(false)}
        />
      )}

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
