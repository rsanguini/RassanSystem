import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import { DIAS_RETORNO_PADRAO, somarDias } from '@/shared/dominio'
import {
  ETAPAS, ORIGENS_COTACAO, PRODUTOS, type Documento, type Etapa, type ItemCotacao, type OrigemCotacao,
  type Produto, type ResumoCliente
} from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'
import { FormAnexarPdf, nomeDoArquivo } from '../componentes/FormAnexarPdf'
import { FormContrato, limparErro } from '../componentes/FormContrato'
import { BarraFiltros, SemResultados } from '../componentes/BarraFiltros'
import { filtroCotacoes, ouNada, PADRAO_COTACOES, useFiltros, useSeguradoras } from '../filtros'
import { useHoje } from '../useHoje'

/** Em "Fechada" e "Perdida" só as mais recentes aparecem de início. */
export const LIMITE_ENCERRADAS = 30

const COLUNAS: Etapa[] = ['nova', 'enviada', 'aguardando', 'fechada', 'perdida']
const ABERTAS: Etapa[] = ['nova', 'enviada', 'aguardando']
const PROXIMA: Partial<Record<Etapa, { etapa: Etapa; rotulo: string }>> = {
  nova: { etapa: 'enviada', rotulo: 'Marcar como enviada' },
  enviada: { etapa: 'aguardando', rotulo: 'Marcar como aguardando' }
}
const rotuloProduto = (p: Produto) => PRODUTOS.find((x) => x.id === p)?.rotulo ?? p

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%', boxSizing: 'border-box' }
const rotuloCampo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
const botaoCartao: CSSProperties = { minHeight: 44, fontSize: 15, padding: '0 12px' }
const linkPdf: CSSProperties = { background: 'none', border: 0, padding: '0 4px', minHeight: 44, fontSize: 15, fontWeight: 600, color: '#004182', cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit', textAlign: 'left', wordBreak: 'break-all' }

type Dialogo =
  | { tipo: 'nova' }
  | { tipo: 'perdida'; item: ItemCotacao }
  | { tipo: 'fechar'; item: ItemCotacao }
  | { tipo: 'pdf'; item: ItemCotacao }
  | { tipo: 'retorno'; item: ItemCotacao }

export function Cotacoes() {
  const hoje = useHoje()
  const [itens, setItens] = useState<ItemCotacao[] | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [dialogo, setDialogo] = useState<Dialogo | null>(null)
  const [todas, setTodas] = useState<Partial<Record<Etapa, boolean>>>({})
  const pedido = useRef(0)
  const [f, mudar, limpar] = useFiltros('cotacoes', PADRAO_COTACOES)
  const seguradoras = useSeguradoras()
  const filtro = filtroCotacoes(f)
  const ativos = Object.keys(filtro).length

  const recarregar = useCallback(() => setRecarga((n) => n + 1), [])

  useEffect(() => {
    const meu = ++pedido.current
    window.api
      .listarCotacoes(hoje, ...(ouNada(filtroCotacoes(f)) ? [filtroCotacoes(f)] : []))
      .then((r) => {
        if (meu !== pedido.current) return
        setItens(r)
        setErro('')
      })
      .catch(() => meu === pedido.current && setErro('Não foi possível carregar as cotações.'))
  }, [hoje, recarga, f])

  async function avancar(it: ItemCotacao, etapa: Etapa) {
    setErro('')
    setAviso('')
    try {
      await window.api.mudarEtapaCotacao(it.id, etapa)
      recarregar()
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível mudar a etapa.'))
      recarregar()
    }
  }

  const fechar = () => setDialogo(null)
  const lista = itens ?? []

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5, flex: '1 1 360px' }}>
          Para vender algo novo. A cotação é feita no Agger; aqui você acompanha o pedido e guarda os PDFs.
        </p>
        <Botao onClick={() => { setAviso(''); setDialogo({ tipo: 'nova' }) }}>Nova cotação</Botao>
      </div>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {aviso && <p role="status" style={{ margin: 0, color: '#1F6B3A', fontWeight: 600 }}>{aviso}</p>}

      <BarraFiltros
        rotuloBusca="Buscar em cotações"
        placeholder="Nome do cliente"
        texto={f.texto}
        aoMudarTexto={(texto) => mudar({ texto })}
        seletores={[
          { id: 'etapa', rotulo: 'Etapa', valor: f.etapa, opcoes: COLUNAS.map((e) => ({ valor: e, rotulo: ETAPAS[e] })), aoMudar: (v) => mudar({ etapa: v as typeof f.etapa }) },
          { id: 'produto', rotulo: 'Produto', valor: f.produto, opcoes: PRODUTOS.map((p) => ({ valor: p.id, rotulo: p.rotulo })), aoMudar: (v) => mudar({ produto: v as typeof f.produto }) },
          { id: 'origem', rotulo: 'Origem', valor: f.origem, opcoes: Object.entries(ORIGENS_COTACAO).map(([valor, rotulo]) => ({ valor, rotulo })), aoMudar: (v) => mudar({ origem: v as typeof f.origem }) },
          { id: 'seguradora', rotulo: 'Seguradora', valor: f.seguradora, opcoes: seguradoras.map((x) => ({ valor: x, rotulo: x })), aoMudar: (seguradora) => mudar({ seguradora }) },
          { id: 'retorno', rotulo: 'Retorno', valor: f.retorno, todos: 'Qualquer', opcoes: [{ valor: 'atrasado', rotulo: 'Atrasado' }, { valor: 'pendente', rotulo: 'Hoje ou atrasado' }], aoMudar: (v) => mudar({ retorno: v as typeof f.retorno }) }
        ]}
        ativos={ativos}
        aoLimpar={limpar}
        total={itens && !erro ? itens.length : null}
      />
      {itens && itens.length === 0 && ativos > 0 && !erro && (
        <SemResultados texto={f.texto} ativos={ativos} aoLimpar={limpar} vazio="" vazioFiltrado="Nenhuma cotação com esses filtros." />
      )}

      <div style={{ display: 'flex', gap: 16, overflowX: 'auto', paddingBottom: 8, alignItems: 'flex-start' }}>
        {COLUNAS.filter((e) => !f.etapa || e === f.etapa).map((etapa) => {
          const daColuna = lista.filter((i) => i.etapa === etapa)
          const encerrada = !ABERTAS.includes(etapa)
          const verTodas = todas[etapa] === true
          const visiveis = encerrada && !verTodas ? daColuna.slice(0, LIMITE_ENCERRADAS) : daColuna
          const nome = ETAPAS[etapa]
          return (
            <section
              key={etapa}
              aria-label={`Coluna ${nome}`}
              style={{ flex: '1 0 270px', background: '#EDE8E0', borderRadius: 14, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 4px 2px' }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{nome}</h2>
                <span aria-label={`${daColuna.length} ${daColuna.length === 1 ? 'cotação' : 'cotações'}`} style={{ background: '#fff', borderRadius: 999, padding: '2px 10px', fontSize: 15, fontWeight: 600 }}>
                  {daColuna.length}
                </span>
              </div>
              {itens && daColuna.length === 0 && <p style={{ margin: 0, padding: '4px', fontSize: 15, color: '#5B6672' }}>Nenhuma cotação.</p>}
              {visiveis.map((it) => (
                <Cartao
                  key={it.id}
                  item={it}
                  recarga={recarga}
                  aoAvancar={(e) => void avancar(it, e)}
                  aoAbrir={(tipo) => { setAviso(''); setDialogo({ tipo, item: it }) }}
                  aoErro={setErro}
                />
              ))}
              {encerrada && daColuna.length > LIMITE_ENCERRADAS && (
                <button
                  type="button"
                  aria-label={verTodas ? `Mostrar só as mais recentes (${nome.toLowerCase()}s)` : `Ver todas as ${nome.toLowerCase()}s (${daColuna.length})`}
                  onClick={() => setTodas((t) => ({ ...t, [etapa]: !verTodas }))}
                  style={{ background: 'none', border: 0, color: '#004182', fontSize: 15, fontWeight: 600, minHeight: 44, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}
                >
                  {verTodas ? 'Mostrar menos' : `Ver todas (${daColuna.length})`}
                </button>
              )}
            </section>
          )
        })}
      </div>

      {dialogo?.tipo === 'nova' && (
        <NovaCotacao hoje={hoje} aoFechar={fechar} aoCriar={() => { fechar(); recarregar() }} />
      )}
      {dialogo?.tipo === 'perdida' && (
        <MarcarPerdida item={dialogo.item} aoFechar={fechar} aoConfirmar={() => { fechar(); recarregar() }} />
      )}
      {dialogo?.tipo === 'retorno' && (
        <AlterarRetorno item={dialogo.item} hoje={hoje} aoFechar={fechar} aoSalvar={() => { fechar(); recarregar() }} />
      )}
      {dialogo?.tipo === 'fechar' && (
        <Modal rotulo={`Fechar cotação de ${dialogo.item.clienteNome}`} aoFechar={fechar}>
          <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Fechar cotação de {dialogo.item.clienteNome}</h2>
          <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5 }}>
            Cadastre o contrato fechado. Os PDFs da cotação passam a aparecer nele.
          </p>
          <FormContrato
            clienteId={dialogo.item.clienteId}
            produtoInicial={dialogo.item.produto}
            produtoFixo
            titulo={`Fechar cotação de ${dialogo.item.clienteNome}`}
            enviar={(d) => window.api.fecharCotacao(dialogo.item.id, d)}
            aoSalvar={() => {
              setAviso(`Contrato criado para ${dialogo.item.clienteNome}. A cotação está em "Fechada".`)
              fechar()
              recarregar()
            }}
            aoCancelar={fechar}
          />
        </Modal>
      )}
      {dialogo?.tipo === 'pdf' && (
        <Modal rotulo={`Anexar PDF à cotação de ${dialogo.item.clienteNome}`} aoFechar={fechar}>
          <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>PDF da cotação de {dialogo.item.clienteNome}</h2>
          <FormAnexarPdf
            clienteId={dialogo.item.clienteId}
            cotacaoId={dialogo.item.id}
            aoGuardar={() => { fechar(); recarregar() }}
            aoCancelar={fechar}
          />
        </Modal>
      )}
    </section>
  )
}

function Cartao({ item, recarga, aoAvancar, aoAbrir, aoErro }: {
  item: ItemCotacao
  recarga: number
  aoAvancar: (etapa: Etapa) => void
  aoAbrir: (tipo: 'perdida' | 'fechar' | 'pdf' | 'retorno') => void
  aoErro: (msg: string) => void
}) {
  const [docs, setDocs] = useState<Documento[]>([])
  const aberta = ABERTAS.includes(item.etapa)
  const proxima = PROXIMA[item.etapa]
  const nome = item.clienteNome
  const quem = `${nome}, ${rotuloProduto(item.produto)}`

  useEffect(() => {
    let ativo = true
    window.api
      .listarDocumentosCotacao(item.id)
      .then((d) => ativo && setDocs(d))
      .catch(() => ativo && aoErro('Não foi possível carregar os PDFs de uma cotação.'))
    return () => { ativo = false }
    // aoErro é o setState da tela (estável)
  }, [item.id, recarga, aoErro])

  async function abrirPdf(d: Documento) {
    try {
      await window.api.abrirPdf(d.id)
    } catch (e) {
      aoErro(limparErro(e, 'Não foi possível abrir o PDF.'))
    }
  }

  return (
    <article
      aria-label={`Cotação de ${nome}, ${rotuloProduto(item.produto)}`}
      style={{ background: '#fff', border: `1px solid ${item.atrasada ? '#A4261C' : '#E5DFD6'}`, borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}
    >
      <strong style={{ fontSize: 16 }}>{nome}</strong>
      <span style={{ fontSize: 15, color: '#5B6672' }}>{rotuloProduto(item.produto)}</span>
      <span style={{ fontSize: 15, color: '#5B6672' }}>Origem: {ORIGENS_COTACAO[item.origem]}</span>
      {aberta && item.retornarEm && (
        <span style={{ fontSize: 15, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', color: '#5B6672' }}>
          <span>Retornar em {dataBR(item.retornarEm)}</span>
          {item.atrasada && (
            <span style={{ background: '#FBE3E0', color: '#A4261C', borderRadius: 999, padding: '2px 10px', fontWeight: 700 }}>Atrasada</span>
          )}
        </span>
      )}
      {item.etapa === 'perdida' && <span style={{ fontSize: 15, color: '#5B6672' }}>Motivo: {item.motivoPerda}</span>}
      {item.etapa === 'fechada' && <span style={{ fontSize: 15, color: '#1F6B3A', fontWeight: 600 }}>Contrato criado</span>}

      {docs.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
          {docs.map((d) => {
            const arq = nomeDoArquivo(d.caminhoRelativo)
            return (
              <li key={d.id}>
                <button type="button" aria-label={`Abrir PDF ${arq} — ${quem}`} onClick={() => void abrirPdf(d)} style={linkPdf}>
                  Abrir PDF · {arq}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
        {aberta && proxima && (
          <Botao aria-label={`${proxima.rotulo} — ${quem}`} style={botaoCartao} onClick={() => aoAvancar(proxima.etapa)}>{proxima.rotulo}</Botao>
        )}
        {aberta && (
          <Botao variante="secundario" aria-label={`Fechar cotação — ${quem}`} style={botaoCartao} onClick={() => aoAbrir('fechar')}>Fechar cotação</Botao>
        )}
        {aberta && (
          <Botao variante="secundario" aria-label={`Marcar como perdida — ${quem}`} style={botaoCartao} onClick={() => aoAbrir('perdida')}>Perdida</Botao>
        )}
        {aberta && (
          <Botao variante="secundario" aria-label={`Alterar retorno — ${quem}`} style={botaoCartao} onClick={() => aoAbrir('retorno')}>Alterar retorno</Botao>
        )}
        {aberta && <Botao variante="secundario" aria-label={`Anexar PDF — ${quem}`} style={botaoCartao} onClick={() => aoAbrir('pdf')}>Anexar PDF</Botao>}
      </div>
    </article>
  )
}

/** Janela com rolagem para formulários longos; Esc fecha e o foco começa nela. */
function Modal({ rotulo, aoFechar, children }: { rotulo: string; aoFechar: () => void; children: React.ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null)
  const aoFecharRef = useRef(aoFechar)
  aoFecharRef.current = aoFechar
  useEffect(() => {
    const abridor = document.activeElement as HTMLElement | null
    caixa.current?.focus()
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); aoFecharRef.current() }
    }
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('keydown', tecla)
      if (abridor && abridor.isConnected) abridor.focus()
    }
  }, [])
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(27,39,51,0.5)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 24, zIndex: 50, overflowY: 'auto' }}>
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-label={rotulo}
        tabIndex={-1}
        style={{ background: '#fff', borderRadius: 14, padding: 28, maxWidth: 640, width: '100%', display: 'flex', flexDirection: 'column', gap: 14, outline: 'none' }}
      >
        {children}
      </div>
    </div>
  )
}

function MarcarPerdida({ item, aoFechar, aoConfirmar }: { item: ItemCotacao; aoFechar: () => void; aoConfirmar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  async function confirmar() {
    setErro('')
    setSalvando(true)
    try {
      await window.api.mudarEtapaCotacao(item.id, 'perdida', motivo.trim())
      aoConfirmar()
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível marcar como perdida.'))
      setSalvando(false)
    }
  }
  return (
    <Confirmar
      aberto
      titulo="Marcar como perdida?"
      mensagem={`A cotação de ${item.clienteNome} (${rotuloProduto(item.produto)}) vai para "Perdida" e não volta para o quadro.`}
      rotuloConfirmar="Sim, marcar como perdida"
      confirmarDesabilitado={!motivo.trim() || salvando}
      aoConfirmar={() => void confirmar()}
      aoCancelar={aoFechar}
    >
      <label style={rotuloCampo}>
        Motivo da perda
        <textarea
          data-foco-inicial
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={3}
          style={{ ...campo, height: 'auto', minHeight: 88, padding: 12, resize: 'vertical' }}
        />
      </label>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
    </Confirmar>
  )
}

function AlterarRetorno({ item, hoje, aoFechar, aoSalvar }: { item: ItemCotacao; hoje: string; aoFechar: () => void; aoSalvar: () => void }) {
  const [data, setData] = useState(item.retornarEm ?? somarDias(hoje, DIAS_RETORNO_PADRAO))
  const [erro, setErro] = useState('')
  async function salvar() {
    setErro('')
    if (!data) return setErro('Informe a data de retorno.')
    try {
      await window.api.alterarRetornoCotacao(item.id, data)
      aoSalvar()
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível alterar a data.'))
    }
  }
  return (
    <Confirmar
      aberto
      titulo="Alterar data de retorno"
      mensagem={`Quando voltar a falar com ${item.clienteNome}?`}
      rotuloConfirmar="Salvar data"
      varianteConfirmar="primario"
      aoConfirmar={() => void salvar()}
      aoCancelar={aoFechar}
    >
      <label style={rotuloCampo}>
        Retornar em
        <input type="date" data-foco-inicial value={data} onChange={(e) => setData(e.target.value)} style={campo} />
      </label>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
    </Confirmar>
  )
}

function NovaCotacao({ hoje, aoFechar, aoCriar }: { hoje: string; aoFechar: () => void; aoCriar: () => void }) {
  const [texto, setTexto] = useState('')
  const [achados, setAchados] = useState<ResumoCliente[]>([])
  const [cliente, setCliente] = useState<ResumoCliente | null>(null)
  const [produto, setProduto] = useState<Produto>('automovel')
  const [origem, setOrigem] = useState<OrigemCotacao>('whatsapp')
  const [retorno, setRetorno] = useState(somarDias(hoje, DIAS_RETORNO_PADRAO))
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const pedido = useRef(0)

  useEffect(() => {
    const t = texto.trim()
    if (!t) { setAchados([]); return }
    const meu = ++pedido.current
    window.api
      .listarClientes({ texto: t }, hoje)
      .then((r) => meu === pedido.current && setAchados(r.slice(0, 8)))
      .catch(() => meu === pedido.current && setErro('Não foi possível buscar clientes.'))
  }, [texto, hoje])

  async function criar() {
    if (!cliente) return
    setErro('')
    setSalvando(true)
    try {
      await window.api.criarCotacao({ clienteId: cliente.id, produto, origem, ...(retorno ? { retornarEm: retorno } : {}) })
      aoCriar()
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível criar a cotação.'))
      setSalvando(false)
    }
  }

  return (
    <Confirmar
      aberto
      titulo="Nova cotação"
      mensagem="Registre o pedido. A cotação em si é feita no Agger."
      rotuloConfirmar="Criar cotação"
      varianteConfirmar="primario"
      confirmarDesabilitado={!cliente || salvando}
      aoConfirmar={() => void criar()}
      aoCancelar={aoFechar}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '55vh', overflowY: 'auto' }}>
        {cliente ? (
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 16 }}>Cliente: <strong>{cliente.nome}</strong></span>
            <Botao variante="secundario" onClick={() => setCliente(null)}>Trocar cliente</Botao>
          </div>
        ) : (
          <>
            <label style={rotuloCampo}>
              Buscar cliente
              <input data-foco-inicial value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nome, telefone ou CPF/CNPJ" style={campo} />
            </label>
            {achados.map((c) => (
              <Botao key={c.id} variante="secundario" aria-label={`Escolher ${c.nome}`} style={{ textAlign: 'left' }} onClick={() => setCliente(c)}>
                {c.nome}
              </Botao>
            ))}
            {texto.trim() && achados.length === 0 && <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>Nenhum cliente encontrado. Cadastre o cliente primeiro.</p>}
          </>
        )}
        <label style={rotuloCampo}>
          Produto
          <select value={produto} onChange={(e) => setProduto(e.target.value as Produto)} style={campo}>
            {PRODUTOS.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
          </select>
        </label>
        <label style={rotuloCampo}>
          Origem
          <select value={origem} onChange={(e) => setOrigem(e.target.value as OrigemCotacao)} style={campo}>
            {(Object.keys(ORIGENS_COTACAO) as OrigemCotacao[]).map((o) => <option key={o} value={o}>{ORIGENS_COTACAO[o]}</option>)}
          </select>
        </label>
        <label style={rotuloCampo}>
          Retornar em
          <input type="date" value={retorno} onChange={(e) => setRetorno(e.target.value)} style={campo} />
        </label>
        {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
      </div>
    </Confirmar>
  )
}
