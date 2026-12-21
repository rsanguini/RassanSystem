import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import { DIAS_RETORNO_PADRAO, somarDias } from '@/shared/dominio'
import {
  ORIGENS_COTACAO, PRODUTOS, type Documento, type Etapa, type ItemCotacao, type PdfEscolhido, type Produto, type ResultadoRegistro
} from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'
import { FormAnexarPdf, nomeDoArquivo } from '../componentes/FormAnexarPdf'
import { limparErro } from '../componentes/FormContrato'
import { BarraFiltros, SemResultados } from '../componentes/BarraFiltros'
import {
  CamposContratoFechado, contarPdfs, contratoFechadoInicial, EscolherPdfs, lerContratoFechado, type EstadoContratoFechado
} from '../componentes/Registro'
import { filtroCotacoes, ouNada, PADRAO_COTACOES, useFiltros, useSeguradoras } from '../filtros'
import { useHoje } from '../useHoje'
import { NovoOrcamento } from './NovoOrcamento'

/** Em "Fechadas" e "Perdidas" só as mais recentes aparecem de início. */
export const LIMITE_ENCERRADAS = 30

/** Três colunas: "Em aberto" junta nova (dados antigos), enviada e aguardando: a cotação já foi mandada ao cliente. */
type Coluna = 'aberta' | 'fechada' | 'perdida'
const COLUNAS: { id: Coluna; nome: string; etapas: Etapa[] }[] = [
  { id: 'aberta', nome: 'Em aberto', etapas: ['nova', 'enviada', 'aguardando'] },
  { id: 'fechada', nome: 'Fechadas', etapas: ['fechada'] },
  { id: 'perdida', nome: 'Perdidas', etapas: ['perdida'] }
]
const ABERTAS: Etapa[] = ['nova', 'enviada', 'aguardando']
const rotuloProduto = (p: Produto) => PRODUTOS.find((x) => x.id === p)?.rotulo ?? p

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%', boxSizing: 'border-box' }
const rotuloCampo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
const botaoCartao: CSSProperties = { minHeight: 44, fontSize: 15, padding: '0 12px' }
const linkPdf: CSSProperties = { background: 'none', border: 0, padding: '0 4px', minHeight: 44, fontSize: 15, fontWeight: 600, color: '#004182', cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit', textAlign: 'left', wordBreak: 'break-all' }

type Dialogo =
  | { tipo: 'perdida'; item: ItemCotacao }
  | { tipo: 'fechar'; item: ItemCotacao }
  | { tipo: 'pdf'; item: ItemCotacao }
  | { tipo: 'retorno'; item: ItemCotacao }

export interface CotacoesProps {
  /** abre já com o painel "Registrar cotação" (atalho do Início) */
  registrarAberto?: boolean
}

export function Cotacoes({ registrarAberto = false }: CotacoesProps = {}) {
  const hoje = useHoje()
  const [registrando, setRegistrando] = useState(registrarAberto)
  const [itens, setItens] = useState<ItemCotacao[] | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [dialogo, setDialogo] = useState<Dialogo | null>(null)
  const [todas, setTodas] = useState<Partial<Record<Coluna, boolean>>>({})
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

  const fechar = () => setDialogo(null)
  const lista = itens ?? []

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5, flex: '1 1 360px' }}>
          A cotação é feita no Agger e enviada ao cliente; aqui você registra e acompanha a resposta: fechou ou perdeu.
        </p>
        {!registrando && (
          <Botao onClick={() => { setAviso(''); setRegistrando(true) }} style={{ minHeight: 48, padding: '0 24px' }}>+ Registrar cotação</Botao>
        )}
      </div>
      {registrando && <NovoOrcamento aoRegistrar={recarregar} aoFechar={() => setRegistrando(false)} />}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {aviso && <p role="status" style={{ margin: 0, color: '#1F6B3A', fontWeight: 600 }}>{aviso}</p>}

      <BarraFiltros
        rotuloBusca="Buscar em cotações"
        placeholder="Nome do cliente"
        texto={f.texto}
        aoMudarTexto={(texto) => mudar({ texto })}
        seletores={[
          { id: 'etapa', rotulo: 'Situação', valor: f.etapa, opcoes: COLUNAS.map((c) => ({ valor: c.id, rotulo: c.nome })), aoMudar: (v) => mudar({ etapa: v as typeof f.etapa }) },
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
        {COLUNAS.filter((c) => !f.etapa || c.id === f.etapa || c.etapas.includes(f.etapa as Etapa)).map(({ id: coluna, nome, etapas }) => {
          const daColuna = lista.filter((i) => etapas.includes(i.etapa))
          const encerrada = coluna !== 'aberta'
          const verTodas = todas[coluna] === true
          const visiveis = encerrada && !verTodas ? daColuna.slice(0, LIMITE_ENCERRADAS) : daColuna
          return (
            <section
              key={coluna}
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
                  aoAbrir={(tipo) => { setAviso(''); setDialogo({ tipo, item: it }) }}
                  aoErro={setErro}
                />
              ))}
              {encerrada && daColuna.length > LIMITE_ENCERRADAS && (
                <button
                  type="button"
                  aria-label={verTodas ? `Mostrar só as mais recentes (${nome.toLowerCase()})` : `Ver todas as ${nome.toLowerCase()} (${daColuna.length})`}
                  onClick={() => setTodas((t) => ({ ...t, [coluna]: !verTodas }))}
                  style={{ background: 'none', border: 0, color: '#004182', fontSize: 15, fontWeight: 600, minHeight: 44, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}
                >
                  {verTodas ? 'Mostrar menos' : `Ver todas (${daColuna.length})`}
                </button>
              )}
            </section>
          )
        })}
      </div>

      {dialogo?.tipo === 'perdida' && (
        <MarcarPerdida item={dialogo.item} aoFechar={fechar} aoConfirmar={() => { fechar(); recarregar() }} />
      )}
      {dialogo?.tipo === 'retorno' && (
        <AlterarRetorno item={dialogo.item} hoje={hoje} aoFechar={fechar} aoSalvar={() => { fechar(); recarregar() }} />
      )}
      {dialogo?.tipo === 'fechar' && (
        <Modal rotulo={`Fechou: cotação de ${dialogo.item.clienteNome}`} aoFechar={fechar}>
          <FormFechou
            item={dialogo.item}
            hoje={hoje}
            aoCancelar={fechar}
            aoSalvar={(r) => {
              const extra = r.falhas.length ? ` ${r.falhas.length === 1 ? '1 PDF não foi anexado' : `${r.falhas.length} PDFs não foram anexados`}: ${r.falhas.map((x) => `${x.nome} (${x.motivo})`).join('; ')}.` : ''
              setAviso(`Registrado: ${dialogo.item.clienteNome} fechou ${rotuloProduto(dialogo.item.produto)} · contrato criado · ${contarPdfs(r.anexados)}.${extra}`)
              fechar()
              recarregar()
            }}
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

function Cartao({ item, recarga, aoAbrir, aoErro }: {
  item: ItemCotacao
  recarga: number
  aoAbrir: (tipo: 'perdida' | 'fechar' | 'pdf' | 'retorno') => void
  aoErro: (msg: string) => void
}) {
  const [docs, setDocs] = useState<Documento[]>([])
  const aberta = ABERTAS.includes(item.etapa)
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
        {aberta && (
          <div style={{ display: 'flex', gap: 8 }}>
            <Botao aria-label={`Fechou — ${quem}`} style={{ ...botaoCartao, flex: 1, background: '#1E6B3A', borderColor: '#1E6B3A' }} onClick={() => aoAbrir('fechar')}>Fechou</Botao>
            <Botao variante="perigo" aria-label={`Perdeu — ${quem}`} style={{ ...botaoCartao, flex: 1 }} onClick={() => aoAbrir('perdida')}>Perdeu</Botao>
          </div>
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
      titulo="Perdeu esta cotação?"
      mensagem={`A cotação de ${item.clienteNome} (${rotuloProduto(item.produto)}) vai para "Perdidas" e não volta para "Em aberto".`}
      rotuloConfirmar="Sim, perdeu"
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

/** "Fechou": dados do contrato + PDF (obrigatório se a cotação ainda não tem PDF). Cria o contrato e liga os PDFs. */
function FormFechou({ item, hoje, aoCancelar, aoSalvar }: { item: ItemCotacao; hoje: string; aoCancelar: () => void; aoSalvar: (r: ResultadoRegistro) => void }) {
  const [estado, setEstado] = useState<EstadoContratoFechado>(() => contratoFechadoInicial(hoje))
  const [arquivos, setArquivos] = useState<PdfEscolhido[]>([])
  const [temPdf, setTemPdf] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let ativo = true
    window.api.listarDocumentosCotacao(item.id).then((d) => ativo && setTemPdf(d.length > 0)).catch(() => undefined)
    return () => { ativo = false }
  }, [item.id])

  async function salvar() {
    setErro('')
    const { problemas, dados } = lerContratoFechado(estado, item.produto)
    if (problemas.length) return setErro(problemas.join(' '))
    if (!temPdf && arquivos.length === 0) return setErro('Cotação fechada: anexe o PDF.')
    setSalvando(true)
    try {
      aoSalvar(await window.api.concluirCotacao(item.id, { contrato: dados, pdfs: arquivos.map((a) => a.token) }, hoje))
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível registrar o fechamento.'))
      setSalvando(false)
    }
  }

  return (
    <form
      noValidate
      aria-label={`Fechou: cotação de ${item.clienteNome}`}
      onSubmit={(e) => { e.preventDefault(); void salvar() }}
      onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void salvar() } }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Fechou: {item.clienteNome} · {rotuloProduto(item.produto)}</h2>
      <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5 }}>
        O contrato é criado e a cotação vai para "Fechadas". O PDF fica na pasta do cliente.
      </p>
      <CamposContratoFechado produto={item.produto} estado={estado} aoMudar={setEstado} />
      <EscolherPdfs arquivos={arquivos} aoMudar={setArquivos} aoErro={setErro} rotulo={temPdf ? 'Anexar mais PDFs (opcional)' : 'Anexar PDF da cotação fechada'} />
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Botao type="submit" disabled={salvando} style={{ minHeight: 48 }}>Registrar fechamento</Botao>
        <Botao variante="secundario" onClick={aoCancelar} style={{ minHeight: 48 }}>Cancelar</Botao>
      </div>
    </form>
  )
}
