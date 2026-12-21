import { useId, useRef, useState } from 'react'
import { dataBR } from '@/shared/data'
import { SITUACOES_SINISTRO, type ContratoFicha, type PdfEscolhido, type ResultadoRegistro, type SituacaoSinistro, type SugestaoCliente } from '@/shared/tipos'
import { Botao } from './Botao'
import { limparErro } from './FormContrato'
import {
  avisoRegistro, campoRegistro, contarPdfs, EscolherCliente, EscolherContrato, EscolherPdfs, FaixaRegistro, nomeProduto, OpcoesComo,
  PainelRegistro, rotuloRegistro, type Faixa
} from './Registro'
import { useHoje } from '../useHoje'

const TIPOS_COMUNS = ['Colisão', 'Roubo', 'Furto', 'Vidros', 'Incêndio', 'Danos elétricos', 'Alagamento', 'Assistência 24h']
type Como = 'aberto' | 'em_analise' | 'encerrado_ja'
const FINAIS: SituacaoSinistro[] = ['pago', 'negado', 'encerrado']

/** Painel "Registrar sinistro": cliente → seguro → tipo, data, como está (aberto, em análise ou já encerrado), descrição e PDFs opcionais. */
export function RegistrarSinistro({ aoRegistrar, aoFechar }: { aoRegistrar?: () => void; aoFechar?: () => void }) {
  const hoje = useHoje()
  const id = useId()
  const [cliente, setCliente] = useState<SugestaoCliente | null>(null)
  const [contrato, setContrato] = useState<ContratoFicha | null>(null)
  const [tipo, setTipo] = useState('')
  const [data, setData] = useState(hoje)
  const [como, setComo] = useState<Como>('aberto')
  const [final, setFinal] = useState<SituacaoSinistro>('pago')
  const [descricao, setDescricao] = useState('')
  const [arquivos, setArquivos] = useState<PdfEscolhido[]>([])
  const [erros, setErros] = useState<{ cliente?: string; contrato?: string; tipo?: string; data?: string }>({})
  const [faixa, setFaixa] = useState<Faixa | null>(null)
  const [falhas, setFalhas] = useState<ResultadoRegistro['falhas']>([])
  const salvando = useRef(false)
  const refBusca = useRef<HTMLInputElement>(null)
  const refTipo = useRef<HTMLInputElement>(null)

  async function salvar() {
    if (salvando.current) return
    const e: typeof erros = {}
    if (!cliente) e.cliente = 'Escolha o cliente'
    else if (!contrato) e.contrato = 'Escolha o seguro'
    if (!tipo.trim()) e.tipo = 'Informe o tipo do sinistro'
    if (!data) e.data = 'Informe a data da ocorrência'
    else if (data > hoje) e.data = 'A data não pode ser depois de hoje'
    setErros(e)
    if (e.cliente) return refBusca.current?.focus()
    if (e.contrato) return
    if (e.tipo) return refTipo.current?.focus()
    if (e.data || !contrato) return document.getElementById(`${id}-data`)?.focus()
    const situacao: SituacaoSinistro = como === 'encerrado_ja' ? final : como
    salvando.current = true
    setFaixa(null); setFalhas([])
    try {
      const r = await window.api.registrarSinistro({
        contratoId: contrato.id, data, tipo: tipo.trim(), situacao, ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
        pdfs: arquivos.map((a) => a.token)
      }, hoje)
      setFaixa({
        tipo: 'sucesso',
        texto: `Registrado: ${r.clienteNome} · ${nomeProduto(contrato.produto)} · ${tipo.trim()} em ${dataBR(data)} · ${SITUACOES_SINISTRO[situacao].toLowerCase()} · ${contarPdfs(r.anexados)}`
      })
      setFalhas(r.falhas)
      setCliente(null); setContrato(null); setTipo(''); setData(hoje); setComo('aberto'); setFinal('pago'); setDescricao(''); setArquivos([]); setErros({})
      aoRegistrar?.()
      setTimeout(() => refBusca.current?.focus(), 0)
    } catch (err) {
      setFaixa({ tipo: 'erro', texto: limparErro(err, 'Não foi possível registrar o sinistro.') })
    } finally {
      salvando.current = false
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <FaixaRegistro faixa={faixa} falhas={falhas} ondeAnexar="na ficha do cliente" />
      <PainelRegistro titulo="Registrar sinistro" dica="Cliente, seguro, tipo e data. Se já terminou, registre como encerrado. Ctrl+Enter salva." aoFechar={aoFechar} aoSalvar={() => void salvar()}>
        <EscolherCliente
          escolhido={cliente} aoEscolher={(c) => { setCliente(c); setContrato(null); setErros({}) }} erro={erros.cliente} entradaRef={refBusca}
          aoConfirmar={() => setTimeout(() => refTipo.current?.focus(), 0)}
        />
        {cliente && (
          <EscolherContrato
            clienteId={cliente.id} hoje={hoje} escolhido={contrato} aoEscolher={(c) => { setContrato(c); setErros((x) => ({ ...x, contrato: undefined })) }}
            erro={erros.contrato} vazio="Este cliente não tem seguro cadastrado. Cadastre o contrato na ficha primeiro."
          />
        )}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={rotuloRegistro}>
              Tipo do sinistro
              <input
                ref={refTipo} list={`${id}-tipos`} value={tipo} aria-invalid={Boolean(erros.tipo)}
                onChange={(e) => { setTipo(e.target.value); setErros((x) => ({ ...x, tipo: undefined })) }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); document.getElementById(`${id}-data`)?.focus() } }}
                style={campoRegistro}
              />
              <datalist id={`${id}-tipos`}>{TIPOS_COMUNS.map((t) => <option key={t} value={t} />)}</datalist>
            </label>
            {erros.tipo && <span style={avisoRegistro}>{erros.tipo}</span>}
          </div>
          <div style={{ flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={rotuloRegistro}>
              Data da ocorrência
              <input id={`${id}-data`} type="date" max={hoje} value={data} aria-invalid={Boolean(erros.data)} onChange={(e) => { setData(e.target.value); setErros((x) => ({ ...x, data: undefined })) }} style={campoRegistro} />
            </label>
            {erros.data && <span style={avisoRegistro}>{erros.data}</span>}
          </div>
        </div>
        <OpcoesComo<Como>
          valor={como} aoMudar={setComo}
          opcoes={[{ valor: 'aberto', rotulo: 'Aberto' }, { valor: 'em_analise', rotulo: 'Em análise' }, { valor: 'encerrado_ja', rotulo: 'Já encerrado' }]}
        />
        {como === 'encerrado_ja' && (
          <OpcoesComo<SituacaoSinistro> rotulo="Como terminou" valor={final} aoMudar={setFinal} opcoes={FINAIS.map((s) => ({ valor: s, rotulo: SITUACOES_SINISTRO[s] }))} />
        )}
        <label style={rotuloRegistro}>
          Descrição (opcional)
          <textarea rows={2} value={descricao} onChange={(e) => setDescricao(e.target.value)} style={{ ...campoRegistro, height: 'auto', minHeight: 72, padding: 12, resize: 'vertical' }} />
        </label>
        <EscolherPdfs arquivos={arquivos} aoMudar={setArquivos} rotulo="Anexar PDFs (opcional)" aoErro={(m) => setFaixa({ tipo: 'erro', texto: m })} />
        <Botao type="submit" style={{ minHeight: 48, width: '100%' }}>Registrar sinistro</Botao>
      </PainelRegistro>
    </div>
  )
}
