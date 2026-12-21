import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import {
  diasParaVencer, faixaVencimento, filtrarRenovacoes, ordenarRenovacoes, separarConcluidos, somarUmAno
} from '@/shared/dominio'
import {
  PRODUTOS, SITUACOES_RENOVACAO, type ItemRenovacao, type NovaVigencia, type Produto, type SituacaoRenovacao
} from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'
import { ConcluirRenovacao, RegistrarRenovacao } from '../componentes/RegistrarRenovacao'
import { FaixaRegistro, type Faixa } from '../componentes/Registro'
import { formatarPremio, lerPremio } from '@/shared/campos'
import { CampoMascarado } from '../componentes/CampoMascarado'
import { limparErro } from '../componentes/FormContrato'
import { BarraFiltros, SemResultados } from '../componentes/BarraFiltros'
import { COR_FAIXA, textoDias } from '../faixas'
import { filtroRenovacoes, ouNada, PADRAO_RENOVACOES, useFiltros, useSeguradoras, type FaixaTela } from '../filtros'
import { useHoje } from '../useHoje'

export type FiltroFaixa = FaixaTela
type Modo = 'urgencia' | 'vencimento' | 'nome'

/** Tempo em que a linha marcada continua no lugar e destacada, antes de reordenar. */
export const MS_DESTAQUE = 1800

const SITUACOES = Object.keys(SITUACOES_RENOVACAO) as SituacaoRenovacao[]
const FAIXAS: { id: FiltroFaixa; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todos' },
  { id: 'vencido', rotulo: 'Vencidos' },
  { id: 'ate30', rotulo: 'Até 30 dias' },
  { id: 'de31a60', rotulo: '31 a 60 dias' }
]
const MODOS: { id: Modo; rotulo: string }[] = [
  { id: 'urgencia', rotulo: 'Urgência' },
  { id: 'vencimento', rotulo: 'Vencimento' },
  { id: 'nome', rotulo: 'Nome' }
]
const rotuloProduto = (p: Produto) => PRODUTOS.find((x) => x.id === p)?.rotulo ?? p

const chip = (ativo: boolean): CSSProperties => ({
  minHeight: 44, padding: '0 16px', borderRadius: 999, fontSize: 15, fontWeight: 600, cursor: 'pointer',
  border: '1px solid #004182', background: ativo ? '#004182' : '#fff', color: ativo ? '#fff' : '#004182'
})
const opcao = (ativo: boolean): CSSProperties => ({
  minHeight: 44, padding: '0 14px', borderRadius: 8, fontSize: 15, fontWeight: 600, cursor: 'pointer',
  border: '1px solid #004182', background: ativo ? '#004182' : '#fff', color: ativo ? '#fff' : '#004182'
})
const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%', boxSizing: 'border-box' }
const rotuloCampo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }

export interface RenovacoesProps {
  /** vindo dos cartões do Início */
  faixaInicial?: FiltroFaixa
  /** abre a ficha do cliente (o nome vira botão quando existe) */
  aoAbrirCliente?: (clienteId: number) => void
  /** abre já com o painel "Registrar renovação" (atalho do Início) */
  registrarAberto?: boolean
}

export function Renovacoes({ faixaInicial = 'todas', aoAbrirCliente, registrarAberto = false }: RenovacoesProps) {
  const hoje = useHoje()
  const [registrando, setRegistrando] = useState(registrarAberto)
  const [concluindo, setConcluindo] = useState<ItemRenovacao | null>(null)
  const [faixaConcluir, setFaixaConcluir] = useState<{ faixa: Faixa; falhas: { nome: string; motivo: string }[] } | null>(null)
  const [itens, setItens] = useState<ItemRenovacao[] | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [erro, setErro] = useState('')
  const [f, mudar, limpar] = useFiltros('renovacoes', PADRAO_RENOVACOES, faixaInicial !== 'todas' ? { faixa: faixaInicial } : undefined)
  const { situacao, produto, faixa } = f
  const seguradoras = useSeguradoras()
  const filtroMain = filtroRenovacoes(f)
  const ativos = Object.keys(filtroMain).length + (situacao !== 'todas' ? 1 : 0) + (produto !== 'todos' ? 1 : 0) + (faixa !== 'todas' ? 1 : 0)
  const setSituacao = (situacao: typeof f.situacao) => mudar({ situacao })
  const setProduto = (produto: typeof f.produto) => mudar({ produto })
  const setFaixa = (faixa: FiltroFaixa) => mudar({ faixa })
  const [modo, setModo] = useState<Modo>('urgencia')
  const [verConcluidos, setVerConcluidos] = useState(false)
  // linha recém-marcada: continua onde estava (com a situação antiga para ordenar/agrupar/filtrar) por 1,8 s
  const [segura, setSegura] = useState<{ id: number; antiga: SituacaoRenovacao } | null>(null)
  const seguraRef = useRef(segura)
  seguraRef.current = segura
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [vigencia, setVigencia] = useState<ItemRenovacao | null>(null)
  const pedido = useRef(0)

  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    const meu = ++pedido.current
    window.api
      .listarRenovaveis(hoje, ...(ouNada(filtroRenovacoes(f)) ? [filtroRenovacoes(f)] : []))
      .then((r) => {
        if (meu !== pedido.current) return
        setItens(r)
        setErro('')
      })
      .catch(() => meu === pedido.current && setErro('Não foi possível carregar as renovações.'))
  }, [hoje, recarga, f.texto, f.seguradora])

  async function marcar(it: ItemRenovacao, nova: SituacaoRenovacao) {
    if (it.situacao === nova) return
    setErro('')
    // "Renovado" só abre a nova vigência: renovar() marca renovado junto com ela; cancelar não muda nada
    if (nova === 'renovado') {
      setVigencia(it)
      return
    }
    try {
      await window.api.marcarRenovacao(it.contratoId, nova)
    } catch {
      setErro('Não foi possível marcar a renovação.')
      return
    }
    setItens((cur) => cur && cur.map((x) => (x.contratoId === it.contratoId ? { ...x, situacao: nova } : x)))
    const antiga = seguraRef.current?.id === it.contratoId ? seguraRef.current.antiga : it.situacao
    setSegura({ id: it.contratoId, antiga })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setSegura(null), MS_DESTAQUE)
  }

  const { visiveis, concluidos, produtosPresentes } = useMemo(() => {
    const lista = itens ?? []
    // vista "efetiva": a linha segurada ainda conta com a situação antiga
    const efetiva = lista.map((i) => (segura && i.contratoId === segura.id ? { ...i, situacao: segura.antiga } : i))
    const real = new Map(lista.map((i) => [i.contratoId, i]))
    const filtrados = filtrarRenovacoes(efetiva, {
      situacao: situacao === 'todas' ? undefined : situacao,
      produto: produto === 'todos' ? undefined : produto
    }).filter((i) => faixa === 'todas' || faixaVencimento(diasParaVencer(i.fim, hoje)) === faixa)
    const { ativos, concluidos: feitos } = separarConcluidos(ordenarRenovacoes(filtrados, modo, hoje))
    const reais = (xs: ItemRenovacao[]) => xs.map((i) => real.get(i.contratoId)!)
    return {
      visiveis: reais(ativos),
      concluidos: reais(feitos),
      produtosPresentes: PRODUTOS.filter((p) => lista.some((i) => i.produto === p.id))
    }
  }, [itens, segura, situacao, produto, faixa, modo, hoje])

  const linhas = verConcluidos ? [...visiveis, ...concluidos] : visiveis

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.5, flex: '1 1 360px' }}>
          Seguros que já existem e vencem nos próximos 60 dias. Marque como está cada renovação.
        </p>
        {!registrando && (
          <Botao onClick={() => setRegistrando(true)} style={{ minHeight: 48, padding: '0 24px' }}>+ Registrar renovação</Botao>
        )}
      </div>
      {registrando && <RegistrarRenovacao aoRegistrar={() => setRecarga((n) => n + 1)} aoFechar={() => setRegistrando(false)} />}
      {faixaConcluir && <FaixaRegistro faixa={faixaConcluir.faixa} falhas={faixaConcluir.falhas} ondeAnexar="na ficha do cliente" />}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}

      <BarraFiltros
        rotuloBusca="Buscar em renovações"
        placeholder="Nome do cliente"
        texto={f.texto}
        aoMudarTexto={(texto) => mudar({ texto })}
        seletores={[{ id: 'seguradora', rotulo: 'Seguradora', valor: f.seguradora, opcoes: seguradoras.map((x) => ({ valor: x, rotulo: x })), aoMudar: (seguradora) => mudar({ seguradora }) }]}
        ativos={ativos}
        aoLimpar={limpar}
        total={itens && !erro ? linhas.length : null}
      />
      <div style={{ background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Grupo titulo="Vencimento">
          {FAIXAS.map((f) => (
            <button key={f.id} type="button" aria-label={`Filtrar vencimento: ${f.rotulo}`} aria-pressed={faixa === f.id} onClick={() => setFaixa(f.id)} style={chip(faixa === f.id)}>{f.rotulo}</button>
          ))}
        </Grupo>
        <Grupo titulo="Situação">
          {(['todas', 'sem_resposta', ...SITUACOES] as const).map((s) => {
            const r = s === 'todas' ? 'Todas' : s === 'sem_resposta' ? 'Sem resposta' : SITUACOES_RENOVACAO[s]
            return (
              <button key={s} type="button" aria-label={`Filtrar situação: ${r}`} aria-pressed={situacao === s} onClick={() => setSituacao(s)} style={chip(situacao === s)}>{r}</button>
            )
          })}
        </Grupo>
        <Grupo titulo="Produto">
          <button type="button" aria-label="Filtrar produto: Todos" aria-pressed={produto === 'todos'} onClick={() => setProduto('todos')} style={chip(produto === 'todos')}>Todos</button>
          {produtosPresentes.map((p) => (
            <button key={p.id} type="button" aria-label={`Filtrar produto: ${p.rotulo}`} aria-pressed={produto === p.id} onClick={() => setProduto(p.id)} style={chip(produto === p.id)}>{p.rotulo}</button>
          ))}
        </Grupo>
        <Grupo titulo="Ordenar por">
          {MODOS.map((m) => (
            <button key={m.id} type="button" aria-label={`Ordenar por ${m.rotulo.toLowerCase()}`} aria-pressed={modo === m.id} onClick={() => setModo(m.id)} style={chip(modo === m.id)}>{m.rotulo}</button>
          ))}
        </Grupo>
      </div>

      {itens && linhas.length === 0 && !erro && (
        <SemResultados texto={f.texto} ativos={ativos} aoLimpar={limpar} vazio="Nenhuma renovação com esses filtros." vazioFiltrado="Nenhuma renovação com esses filtros." />
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {linhas.map((it) => {
          const dias = diasParaVencer(it.fim, hoje)
          const cor = COR_FAIXA[faixaVencimento(dias)]
          const destacado = segura?.id === it.contratoId
          return (
            <li
              key={it.contratoId}
              data-destacado={destacado ? 'true' : undefined}
              style={{
                display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between',
                padding: 16, borderRadius: 14, background: destacado ? '#FCEFD3' : '#fff',
                border: `1px solid ${destacado ? '#A88E71' : '#E5DFD6'}`, transition: 'background 0.3s'
              }}
            >
              <div style={{ minWidth: 220, flex: '1 1 260px' }}>
                {aoAbrirCliente ? (
                  <button
                    type="button"
                    data-testid="cliente"
                    aria-label={`Abrir ficha de ${it.clienteNome}`}
                    onClick={() => aoAbrirCliente(it.clienteId)}
                    style={{ background: 'none', border: 0, padding: '0 4px', margin: '0 -4px', minHeight: 44, fontSize: 16, fontWeight: 700, color: '#004182', cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit' }}
                  >
                    {it.clienteNome}
                  </button>
                ) : (
                  <strong data-testid="cliente" style={{ fontSize: 16 }}>{it.clienteNome}</strong>
                )}
                <div style={{ color: '#5B6672' }}>{rotuloProduto(it.produto)} · {it.seguradora}</div>
                <div style={{ fontSize: 15, color: '#5B6672', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <span>{dias < 0 ? 'Venceu' : 'Vence'} em {dataBR(it.fim)}</span>
                  <span style={{ background: cor.fundo, color: cor.texto, borderRadius: 999, padding: '2px 10px', fontWeight: 600 }}>{textoDias(it.fim, hoje)}</span>
                </div>
                {(it.retornarEm || it.nota) && (it.situacao === 'aguardando_cliente' || it.situacao === 'em_negociacao') && (
                  <div style={{ fontSize: 15, color: '#1B2733', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    {it.retornarEm && (
                      <span style={{ fontWeight: 600, color: it.retornarEm < hoje ? '#A4261C' : '#1B2733' }}>
                        Retornar em {dataBR(it.retornarEm)}{it.retornarEm < hoje ? ' (atrasado)' : ''}
                      </span>
                    )}
                    {it.nota && <span style={{ color: '#5B6672' }}>· {it.nota}</span>}
                  </div>
                )}
              </div>
              <div role="group" aria-label={`Situação da renovação de ${it.clienteNome}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {SITUACOES.map((s) => (
                  <button key={s} type="button" aria-pressed={it.situacao === s} onClick={() => void marcar(it, s)} style={opcao(it.situacao === s)}>
                    {SITUACOES_RENOVACAO[s]}
                  </button>
                ))}
                {(it.situacao === 'aguardando_cliente' || it.situacao === 'em_negociacao') && (
                  <button
                    type="button" aria-label={`Concluir renovação de ${it.clienteNome}, ${rotuloProduto(it.produto)}`}
                    onClick={() => { setFaixaConcluir(null); setConcluindo(it) }}
                    style={{ ...opcao(false), background: '#1E6B3A', borderColor: '#1E6B3A', color: '#fff' }}
                  >
                    Concluir
                  </button>
                )}
                {it.situacao === 'renovado' && (
                  <button type="button" onClick={() => setVigencia(it)} style={{ ...opcao(false), borderColor: '#A88E71', color: '#7A4B00' }}>
                    Nova vigência
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {concluidos.length > 0 && (
        <button
          type="button"
          onClick={() => setVerConcluidos((v) => !v)}
          style={{ alignSelf: 'flex-start', background: 'none', border: 0, color: '#004182', fontSize: 15, fontWeight: 600, padding: '0', minHeight: 44, cursor: 'pointer', fontFamily: 'inherit' }}
        >
          {verConcluidos ? 'Ocultar concluídos' : `Ver concluídos (${concluidos.length})`}
        </button>
      )}

      {concluindo && (
        <ConcluirRenovacao
          item={concluindo}
          hoje={hoje}
          aoFechar={() => setConcluindo(null)}
          aoConcluir={(texto, falhas) => {
            setConcluindo(null)
            setFaixaConcluir({ faixa: { tipo: 'sucesso', texto }, falhas })
            setRecarga((n) => n + 1)
          }}
        />
      )}
      {vigencia && (
        <NovaVigenciaForm
          item={vigencia}
          aoFechar={() => setVigencia(null)}
          aoSalvar={() => { setVigencia(null); setRecarga((n) => n + 1) }}
        />
      )}
    </section>
  )
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <span style={{ fontSize: 15, fontWeight: 700, color: '#5B6672', width: 110 }}>{titulo}</span>
      {children}
    </div>
  )
}

function NovaVigenciaForm({ item, aoFechar, aoSalvar }: { item: ItemRenovacao; aoFechar: () => void; aoSalvar: () => void }) {
  const [inicio, setInicio] = useState(item.fim)
  const [fim, setFim] = useState(somarUmAno(item.fim))
  const [seguradora, setSeguradora] = useState(item.seguradora)
  const [premio, setPremio] = useState('')
  const [erro, setErro] = useState('')
  const [tentou, setTentou] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const valorPremio = lerPremio(premio)
  const premioInvalido = valorPremio !== undefined && (!Number.isFinite(valorPremio) || valorPremio < 0)

  async function salvar() {
    setErro('')
    setTentou(true)
    if (!inicio) return setErro('Informe o início da nova vigência.')
    if (!fim) return setErro('Informe o fim da nova vigência.')
    if (inicio > fim) return setErro('O início da vigência não pode ser depois do fim.')
    const valor = lerPremio(premio)
    if (valor !== undefined && (!Number.isFinite(valor) || valor < 0)) return setErro('Prêmio: informe um valor de zero ou mais.')
    const nova: NovaVigencia = { inicio, fim, seguradora }
    if (valor !== undefined) nova.premio = valor
    setSalvando(true)
    try {
      await window.api.renovar(item.contratoId, nova)
      aoSalvar()
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível salvar a nova vigência.'))
      setSalvando(false)
    }
  }

  return (
    <Confirmar
      aberto
      titulo="Nova vigência"
      mensagem={`Renovação de ${item.clienteNome}. A vigência anterior continua no histórico.`}
      rotuloConfirmar="Salvar nova vigência"
      varianteConfirmar="primario"
      confirmarDesabilitado={salvando}
      aoConfirmar={() => void salvar()}
      aoCancelar={aoFechar}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label style={rotuloCampo}>
          Início da nova vigência
          <input type="date" data-foco-inicial value={inicio} onChange={(e) => setInicio(e.target.value)} style={campo} />
        </label>
        <label style={rotuloCampo}>
          Fim da nova vigência
          <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} style={campo} />
        </label>
        <label style={rotuloCampo}>
          Seguradora
          <input value={seguradora} onChange={(e) => setSeguradora(e.target.value)} style={campo} />
        </label>
        <CampoMascarado
          id="renovar-premio" rotulo="Prêmio (R$)" inputMode="decimal" valor={premio} aoMudar={setPremio}
          formatarAoSair={(v) => { const n = lerPremio(v); return n === undefined || !Number.isFinite(n) || n < 0 ? v : formatarPremio(n) }}
          erro={premioInvalido ? 'Prêmio: informe um valor de zero ou mais.' : ''} mostrarErro={tentou}
        />
        {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      </div>
    </Confirmar>
  )
}
