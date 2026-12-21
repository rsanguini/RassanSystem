import { useId, useState, type CSSProperties, type FormEvent } from 'react'
import {
  erroDocumento, erroPlaca, formatarPremio, lerPremio, mascaraCnpj, mascaraPlaca, normalizarPlaca
} from '@/shared/campos'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import { PRODUTOS, type Contrato, type NovoContrato, type Produto } from '@/shared/tipos'
import { Botao } from './Botao'
import { CampoMascarado } from './CampoMascarado'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }

export const limparErro = (err: unknown, padrao: string) =>
  err instanceof Error && err.message
    ? err.message.replace(/^Error invoking remote method '[^']*': (\w*Error: |Validacao\w+: )?/, '')
    : padrao

export { lerPremio }

export interface FormContratoProps {
  clienteId: number
  aoSalvar: (c: Contrato) => void
  aoCancelar: () => void
  /** produto já escolhido (ex.: vindo de uma cotação) */
  produtoInicial?: Produto
  /** trava o produto (o seletor fica desabilitado) */
  produtoFixo?: boolean
  /** em vez de criarContrato (ex.: fechar cotação) */
  enviar?: (dados: NovoContrato) => Promise<Contrato>
  /** título do formulário (nome acessível) */
  titulo?: string
}

interface Problema { id: string; rotulo: string; msg: string }

const MENSAGEM_PREMIO = 'Prêmio: informe um valor de zero ou mais.'
const formatarPremioAoSair = (v: string) => {
  const n = lerPremio(v)
  return n === undefined || !Number.isFinite(n) || n < 0 ? v : formatarPremio(n)
}

/** Campos genéricos do contrato mais os campos do produto escolhido (CAMPOS_PRODUTO). */
export function FormContrato({ clienteId, aoSalvar, aoCancelar, produtoInicial = 'automovel', produtoFixo = false, enviar, titulo = 'Novo contrato' }: FormContratoProps) {
  const base = useId()
  const [produto, setProduto] = useState<Produto>(produtoInicial)
  const [seguradora, setSeguradora] = useState('')
  const [apolice, setApolice] = useState('')
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [premio, setPremio] = useState('')
  const [pagamento, setPagamento] = useState('')
  const [extras, setExtras] = useState<Record<string, string>>({})
  const [tentou, setTentou] = useState(false)
  /** resumo "Faltam ajustes: …" ou erro vindo do processo principal */
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  function trocarProduto(p: Produto) {
    setProduto(p)
    setExtras({}) // cada produto tem campos próprios
  }

  const valorPremio = lerPremio(premio)
  const problemas: Problema[] = []
  const falta = (id: string, rotulo: string, msg: string) => problemas.push({ id: `${base}-${id}`, rotulo, msg })
  if (!seguradora.trim()) falta('seguradora', 'Seguradora', 'Informe a seguradora.')
  if (!fim) falta('fim', 'Fim da vigência', 'Informe o fim da vigência.')
  if (inicio && fim && inicio > fim) falta('inicio', 'Início da vigência', 'O início da vigência não pode ser depois do fim.')
  if (valorPremio !== undefined && (!Number.isFinite(valorPremio) || valorPremio < 0)) falta('premio', 'Prêmio', MENSAGEM_PREMIO)
  const erroExtra = (chave: string, obrigatorio: boolean, rotuloCampo: string): string => {
    const v = (extras[chave] ?? '').trim()
    if (!v) return obrigatorio ? `Informe: ${rotuloCampo}.` : ''
    if (chave === 'placa') return erroPlaca(v)
    if (chave === 'cnpj') return erroDocumento(v, 'empresa')
    return ''
  }
  for (const c of CAMPOS_PRODUTO[produto]) {
    const msg = erroExtra(c.chave, c.obrigatorio, c.rotulo)
    if (msg) falta(`extra-${c.chave}`, c.rotulo, msg)
  }
  const msgDe = (id: string) => problemas.find((p) => p.id === `${base}-${id}`)?.msg ?? ''

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    setTentou(true)
    if (problemas.length) {
      setErro(`Faltam ajustes: ${problemas.map((p) => p.rotulo).join(', ')}.`)
      document.getElementById(problemas[0].id)?.focus()
      return
    }
    const camposProduto = { ...extras }
    if (camposProduto.placa) camposProduto.placa = normalizarPlaca(camposProduto.placa)
    setSalvando(true)
    try {
      const c = await (enviar ?? ((d: NovoContrato) => window.api.criarContrato(d)))({
        clienteId, produto, seguradora, numeroApolice: apolice, inicio: inicio || undefined, fim,
        premio: valorPremio, formaPagamento: pagamento, camposProduto
      })
      aoSalvar(c)
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível salvar o contrato.'))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={salvar} noValidate aria-label={titulo} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <label style={rotulo}>
        Produto
        <select value={produto} disabled={produtoFixo} onChange={(e) => trocarProduto(e.target.value as Produto)} style={campo}>
          {PRODUTOS.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
        </select>
      </label>
      <CampoMascarado id={`${base}-seguradora`} rotulo="Seguradora ou operadora" valor={seguradora} aoMudar={setSeguradora} erro={msgDe('seguradora')} mostrarErro={tentou} />
      <CampoMascarado id={`${base}-apolice`} rotulo="Número da apólice" valor={apolice} aoMudar={setApolice} />
      <CampoMascarado id={`${base}-inicio`} rotulo="Início da vigência" tipo="date" valor={inicio} aoMudar={setInicio} erro={msgDe('inicio')} mostrarErro={tentou} />
      <CampoMascarado id={`${base}-fim`} rotulo="Fim da vigência" tipo="date" valor={fim} aoMudar={setFim} erro={msgDe('fim')} mostrarErro={tentou} />
      <CampoMascarado
        id={`${base}-premio`} rotulo="Prêmio (R$)" inputMode="decimal" valor={premio} aoMudar={setPremio}
        formatarAoSair={formatarPremioAoSair} erro={msgDe('premio')} mostrarErro={tentou}
      />
      <CampoMascarado id={`${base}-pagamento`} rotulo="Forma de pagamento" valor={pagamento} aoMudar={setPagamento} />

      <fieldset key={produto} style={{ border: '1px solid #E5DFD6', borderRadius: 10, padding: 16, display: 'flex', flexDirection: 'column', gap: 16, margin: 0 }}>
        <legend style={{ fontSize: 15, fontWeight: 700, color: '#004182', padding: '0 6px' }}>
          Dados de {PRODUTOS.find((p) => p.id === produto)!.rotulo}
        </legend>
        {CAMPOS_PRODUTO[produto].map((c) => {
          const valor = extras[c.chave] ?? ''
          const mudar = (v: string) => setExtras((x) => ({ ...x, [c.chave]: v }))
          const nome = c.obrigatorio ? `${c.rotulo} (obrigatório)` : c.rotulo
          if (c.tipo === 'opcoes') {
            return (
              <label key={c.chave} style={rotulo}>
                {nome}
                <select value={valor} onChange={(e) => mudar(e.target.value)} style={campo}>
                  <option value="">Escolha…</option>
                  {c.opcoes!.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </select>
              </label>
            )
          }
          return (
            <CampoMascarado
              key={c.chave}
              id={`${base}-extra-${c.chave}`}
              rotulo={nome}
              tipo={c.tipo === 'data' ? 'date' : c.tipo === 'numero' ? 'number' : undefined}
              valor={valor}
              aoMudar={mudar}
              mascara={c.chave === 'placa' ? mascaraPlaca : c.chave === 'cnpj' ? mascaraCnpj : undefined}
              placeholder={c.chave === 'placa' ? 'ABC-1D23' : c.chave === 'cnpj' ? '00.000.000/0000-00' : undefined}
              erro={msgDe(`extra-${c.chave}`)}
              mostrarErro={tentou}
            />
          )
        })}
      </fieldset>

      <p style={{ margin: 0, fontSize: 14, color: '#5B6672' }}>Só produto, seguradora e fim da vigência são obrigatórios; o resto pode ser completado depois.</p>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 12 }}>
        <Botao type="submit" disabled={salvando}>Salvar contrato</Botao>
        <Botao variante="secundario" onClick={aoCancelar}>Cancelar</Botao>
      </div>
    </form>
  )
}
