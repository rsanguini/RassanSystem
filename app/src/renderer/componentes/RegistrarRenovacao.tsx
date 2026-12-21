import { useId, useRef, useState } from 'react'
import { formatarPremio, lerPremio } from '@/shared/campos'
import { dataBR } from '@/shared/data'
import { DIAS_RETORNO_PADRAO, somarDias, somarUmAno } from '@/shared/dominio'
import {
  SITUACOES_RENOVACAO, type ContratoFicha, type NovaVigencia, type PdfEscolhido, type ResultadoRegistro, type SituacaoRenovacaoAndamento,
  type SugestaoCliente
} from '@/shared/tipos'
import { Botao } from './Botao'
import { Confirmar } from './Confirmar'
import { limparErro } from './FormContrato'
import {
  avisoRegistro, campoRegistro, contarPdfs, EscolherCliente, EscolherContrato, EscolherPdfs, FaixaRegistro, nomeProduto, OpcoesComo,
  PainelRegistro, rotuloRegistro, type Faixa
} from './Registro'
import { useHoje } from '../useHoje'

// ---- Nova vigência (Já renovada / Concluir) ----
export interface EstadoVigencia { inicio: string; fim: string; seguradora: string; premio: string }
export const vigenciaInicial = (c: { fim: string; seguradora: string }): EstadoVigencia =>
  ({ inicio: c.fim, fim: somarUmAno(c.fim), seguradora: c.seguradora, premio: '' })

export function lerVigencia(v: EstadoVigencia): { problema: string; nova: NovaVigencia } {
  const premio = lerPremio(v.premio)
  const problema = !v.inicio ? 'Informe o início da nova vigência.'
    : !v.fim ? 'Informe o fim da nova vigência.'
      : v.inicio > v.fim ? 'O início da vigência não pode ser depois do fim.'
        : premio !== undefined && (!Number.isFinite(premio) || premio < 0) ? 'Prêmio: informe um valor de zero ou mais.' : ''
  return { problema, nova: { inicio: v.inicio, fim: v.fim, ...(v.seguradora.trim() ? { seguradora: v.seguradora.trim() } : {}), ...(premio !== undefined ? { premio } : {}) } }
}

export function CamposVigencia({ estado, aoMudar }: { estado: EstadoVigencia; aoMudar: (e: EstadoVigencia) => void }) {
  const mudar = (p: Partial<EstadoVigencia>) => aoMudar({ ...estado, ...p })
  return (
    <fieldset style={{ margin: 0, padding: 16, border: '1px solid #E5DFD6', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <legend style={{ fontSize: 15, fontWeight: 700, color: '#004182', padding: '0 6px' }}>Nova vigência</legend>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Início da nova vigência
          <input type="date" value={estado.inicio} onChange={(e) => mudar({ inicio: e.target.value })} style={campoRegistro} />
        </label>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Fim da nova vigência
          <input type="date" value={estado.fim} onChange={(e) => mudar({ fim: e.target.value })} style={campoRegistro} />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Seguradora
          <input value={estado.seguradora} onChange={(e) => mudar({ seguradora: e.target.value })} style={campoRegistro} />
        </label>
        <label style={{ ...rotuloRegistro, flex: '1 1 180px' }}>
          Prêmio (R$, opcional)
          <input
            inputMode="decimal" value={estado.premio} onChange={(e) => mudar({ premio: e.target.value })}
            onBlur={() => { const n = lerPremio(estado.premio); if (n !== undefined && Number.isFinite(n) && n >= 0) mudar({ premio: formatarPremio(n) }) }}
            style={campoRegistro}
          />
        </label>
      </div>
    </fieldset>
  )
}

const ANDAMENTO: SituacaoRenovacaoAndamento[] = ['aguardando_cliente', 'em_negociacao']
type Como = 'renovada' | 'andamento'

/** Painel "Registrar renovação": cliente → seguro → já renovada (nova vigência, PDF opcional) ou em andamento (situação, anotação, retorno). */
export function RegistrarRenovacao({ aoRegistrar, aoFechar }: { aoRegistrar?: () => void; aoFechar?: () => void }) {
  const hoje = useHoje()
  const id = useId()
  const [cliente, setCliente] = useState<SugestaoCliente | null>(null)
  const [contrato, setContrato] = useState<ContratoFicha | null>(null)
  const [como, setComo] = useState<Como>('renovada')
  const [vigencia, setVigencia] = useState<EstadoVigencia>({ inicio: '', fim: '', seguradora: '', premio: '' })
  const [situacao, setSituacao] = useState<SituacaoRenovacaoAndamento>('aguardando_cliente')
  const [nota, setNota] = useState('')
  const [retorno, setRetorno] = useState(() => somarDias(hoje, DIAS_RETORNO_PADRAO))
  const [arquivos, setArquivos] = useState<PdfEscolhido[]>([])
  const [erros, setErros] = useState<{ cliente?: string; contrato?: string; form?: string }>({})
  const [faixa, setFaixa] = useState<Faixa | null>(null)
  const [falhas, setFalhas] = useState<ResultadoRegistro['falhas']>([])
  const salvando = useRef(false)
  const refBusca = useRef<HTMLInputElement>(null)

  function escolherContrato(c: ContratoFicha | null) {
    setContrato(c)
    if (c) setVigencia(vigenciaInicial(c))
    setErros((x) => ({ ...x, contrato: undefined }))
  }

  async function salvar() {
    if (salvando.current) return
    const e: typeof erros = {}
    if (!cliente) e.cliente = 'Escolha o cliente'
    else if (!contrato) e.contrato = 'Escolha o seguro'
    const lida = lerVigencia(vigencia)
    if (contrato && como === 'renovada' && lida.problema) e.form = lida.problema
    setErros(e)
    if (e.cliente) return refBusca.current?.focus()
    if (e.contrato || e.form || !contrato) return
    salvando.current = true
    setFaixa(null); setFalhas([])
    try {
      const r = await window.api.registrarRenovacao(
        como === 'renovada'
          ? { contratoId: contrato.id, como, nova: lida.nova, pdfs: arquivos.map((a) => a.token) }
          : { contratoId: contrato.id, como, situacao, ...(nota.trim() ? { nota: nota.trim() } : {}), ...(retorno ? { retornarEm: retorno } : {}) },
        hoje
      )
      const detalhe = como === 'renovada'
        ? `renovada até ${dataBR(vigencia.fim)} · ${contarPdfs(r.anexados)}`
        : `${SITUACOES_RENOVACAO[situacao].toLowerCase()}${retorno ? `, retorno ${dataBR(retorno)}` : ''}`
      setFaixa({ tipo: 'sucesso', texto: `Registrado: ${r.clienteNome} · ${nomeProduto(contrato.produto)} · ${detalhe}` })
      setFalhas(r.falhas)
      setCliente(null); setContrato(null); setComo('renovada'); setNota(''); setSituacao('aguardando_cliente')
      setRetorno(somarDias(hoje, DIAS_RETORNO_PADRAO)); setArquivos([]); setErros({})
      aoRegistrar?.()
      setTimeout(() => refBusca.current?.focus(), 0)
    } catch (err) {
      setFaixa({ tipo: 'erro', texto: limparErro(err, 'Não foi possível registrar a renovação.') })
    } finally {
      salvando.current = false
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <FaixaRegistro faixa={faixa} falhas={falhas} ondeAnexar="na ficha do cliente" />
      <PainelRegistro titulo="Registrar renovação" dica="Já renovou? Registre a nova vigência. Ainda esperando? Deixe em andamento. Ctrl+Enter salva." aoFechar={aoFechar} aoSalvar={() => void salvar()}>
        <EscolherCliente escolhido={cliente} aoEscolher={(c) => { setCliente(c); setContrato(null); setErros({}) }} erro={erros.cliente} entradaRef={refBusca} />
        {cliente && (
          <EscolherContrato
            clienteId={cliente.id} hoje={hoje} escolhido={contrato} aoEscolher={escolherContrato} erro={erros.contrato}
            serve={(c) => c.situacao === 'ativo' && c.situacaoRenovacao !== 'renovado'}
            vazio="Este cliente não tem seguro ativo para renovar."
          />
        )}
        <OpcoesComo<Como> valor={como} opcoes={[{ valor: 'renovada', rotulo: 'Já renovada' }, { valor: 'andamento', rotulo: 'Em andamento' }]} aoMudar={setComo} />
        {como === 'renovada' ? (
          <>
            {contrato ? <CamposVigencia estado={vigencia} aoMudar={setVigencia} /> : <p style={{ margin: 0, fontSize: 15, color: '#5B6672' }}>Escolha o seguro para preencher a nova vigência.</p>}
            <EscolherPdfs arquivos={arquivos} aoMudar={setArquivos} rotulo="Anexar PDF da apólice (opcional)" aoErro={(m) => setFaixa({ tipo: 'erro', texto: m })} />
          </>
        ) : (
          <>
            <OpcoesComo<SituacaoRenovacaoAndamento>
              rotulo="Situação" valor={situacao} aoMudar={setSituacao}
              opcoes={ANDAMENTO.map((s) => ({ valor: s, rotulo: SITUACOES_RENOVACAO[s] }))}
            />
            <label style={rotuloRegistro}>
              Anotação (opcional)
              <input id={`${id}-nota`} value={nota} placeholder="Ex.: pediu desconto, vai pensar" onChange={(e) => setNota(e.target.value)} style={campoRegistro} />
            </label>
            <label style={{ ...rotuloRegistro, maxWidth: 260 }}>
              Retornar ao cliente em
              <input type="date" value={retorno} onChange={(e) => setRetorno(e.target.value)} style={campoRegistro} />
            </label>
          </>
        )}
        {erros.form && <p role="alert" style={avisoRegistro}>{erros.form}</p>}
        <Botao type="submit" style={{ minHeight: 48, width: '100%' }}>Registrar renovação</Botao>
      </PainelRegistro>
    </div>
  )
}

/** "Concluir" uma renovação em andamento: renovada (nova vigência + PDF opcional) ou não renovou (com confirmação). */
export function ConcluirRenovacao({ item, hoje, aoFechar, aoConcluir }: {
  item: { contratoId: number; clienteNome: string; fim: string; seguradora: string; produto: ContratoFicha['produto'] }
  hoje: string
  aoFechar: () => void
  aoConcluir: (texto: string, falhas: ResultadoRegistro['falhas']) => void
}) {
  const [como, setComo] = useState<'renovada' | 'nao_renovou'>('renovada')
  const [vigencia, setVigencia] = useState<EstadoVigencia>(() => vigenciaInicial(item))
  const [arquivos, setArquivos] = useState<PdfEscolhido[]>([])
  const [erro, setErro] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [salvando, setSalvando] = useState(false)

  async function enviar() {
    setErro('')
    const lida = lerVigencia(vigencia)
    if (como === 'renovada' && lida.problema) return setErro(lida.problema)
    if (como === 'nao_renovou' && !confirmar) return setConfirmar(true)
    setSalvando(true)
    try {
      const r = await window.api.concluirRenovacao(item.contratoId,
        como === 'renovada' ? { como, nova: lida.nova, pdfs: arquivos.map((a) => a.token) } : { como }, hoje)
      aoConcluir(como === 'renovada'
        ? `Registrado: ${item.clienteNome} · ${nomeProduto(item.produto)} · renovada até ${dataBR(vigencia.fim)} · ${contarPdfs(r.anexados)}`
        : `Registrado: ${item.clienteNome} · ${nomeProduto(item.produto)} · não renovou`, r.falhas)
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível concluir a renovação.'))
      setSalvando(false)
      setConfirmar(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(27,39,51,0.5)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 24, zIndex: 40, overflowY: 'auto' }}>
      <form
        noValidate
        aria-label={`Concluir renovação de ${item.clienteNome}`}
        onSubmit={(e) => { e.preventDefault(); void enviar() }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !confirmar) { e.preventDefault(); aoFechar() }
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void enviar() }
        }}
        style={{ background: '#fff', borderRadius: 14, padding: 28, maxWidth: 640, width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Concluir renovação: {item.clienteNome}</h2>
        <p style={{ margin: 0, color: '#5B6672' }}>{nomeProduto(item.produto)} · {item.seguradora} · vence {dataBR(item.fim)}</p>
        <OpcoesComo<'renovada' | 'nao_renovou'>
          valor={como} aoMudar={setComo}
          opcoes={[{ valor: 'renovada', rotulo: 'Renovou' }, { valor: 'nao_renovou', rotulo: 'Não renovou' }]}
        />
        {como === 'renovada' && (
          <>
            <CamposVigencia estado={vigencia} aoMudar={setVigencia} />
            <EscolherPdfs arquivos={arquivos} aoMudar={setArquivos} rotulo="Anexar PDF da apólice (opcional)" aoErro={setErro} />
          </>
        )}
        {erro && <p role="alert" style={avisoRegistro}>{erro}</p>}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Botao type="submit" disabled={salvando} style={{ minHeight: 48 }}>Concluir</Botao>
          <Botao variante="secundario" onClick={aoFechar} style={{ minHeight: 48 }}>Cancelar</Botao>
        </div>
      </form>
      {confirmar && (
        <Confirmar
          aberto
          titulo="Não renovou?"
          mensagem={`O seguro de ${item.clienteNome} sai das renovações e aparece em Cancelamentos como "Não renovou". O contrato não é apagado.`}
          rotuloConfirmar="Sim, não renovou"
          confirmarDesabilitado={salvando}
          aoConfirmar={() => void enviar()}
          aoCancelar={() => setConfirmar(false)}
        />
      )}
    </div>
  )
}
