import { useState, type CSSProperties, type FormEvent } from 'react'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import { PRODUTOS, type Contrato, type NovoContrato, type Produto } from '@/shared/tipos'
import { Botao } from './Botao'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }

export const limparErro = (err: unknown, padrao: string) =>
  err instanceof Error && err.message
    ? err.message.replace(/^Error invoking remote method '[^']*': (\w*Error: |Validacao\w+: )?/, '')
    : padrao

/**
 * Prêmio em formato brasileiro: "1.234,56", "1500,5", "1.500" (milhar) ou "1234.56" (ponto decimal, até 2 casas).
 * Vazio → undefined. Qualquer outra coisa (formato americano "1,234.56", "0x10", "1e3", sinal, 3 casas) → NaN.
 */
export function lerPremio(s: string): number | undefined {
  const t = s.trim().replace(/^R\$\s*/, '')
  if (!t) return undefined
  let inteiro = t
  let decimais = ''
  if (t.includes(',')) {
    const partes = t.split(',')
    if (partes.length !== 2) return NaN
    ;[inteiro, decimais] = partes
  } else if (/^\d+\.\d{1,2}$/.test(t)) {
    ;[inteiro, decimais] = t.split('.')
  }
  // parte inteira: só dígitos, ou milhares com ponto a cada 3 dígitos ("12.500")
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(inteiro)) return NaN
  const normal = inteiro.replace(/\./g, '') + (decimais ? `.${decimais}` : '')
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return NaN
  return Number(normal)
}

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

/** Campos genéricos do contrato mais os campos do produto escolhido (CAMPOS_PRODUTO). */
export function FormContrato({ clienteId, aoSalvar, aoCancelar, produtoInicial = 'automovel', produtoFixo = false, enviar, titulo = 'Novo contrato' }: FormContratoProps) {
  const [produto, setProduto] = useState<Produto>(produtoInicial)
  const [seguradora, setSeguradora] = useState('')
  const [apolice, setApolice] = useState('')
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [premio, setPremio] = useState('')
  const [pagamento, setPagamento] = useState('')
  const [extras, setExtras] = useState<Record<string, string>>({})
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  function trocarProduto(p: Produto) {
    setProduto(p)
    setExtras({}) // cada produto tem campos próprios
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (!seguradora.trim()) return setErro('Informe a seguradora.')
    if (!fim) return setErro('Informe o fim da vigência.')
    if (inicio && inicio > fim) return setErro('O início da vigência não pode ser depois do fim.')
    const valor = lerPremio(premio)
    if (valor !== undefined && (!Number.isFinite(valor) || valor < 0)) return setErro('Prêmio: informe um valor de zero ou mais.')
    for (const c of CAMPOS_PRODUTO[produto]) {
      if (c.obrigatorio && !extras[c.chave]?.trim()) return setErro(`Informe: ${c.rotulo}.`)
    }
    setSalvando(true)
    try {
      const c = await (enviar ?? ((d: NovoContrato) => window.api.criarContrato(d)))({
        clienteId, produto, seguradora, numeroApolice: apolice, inicio: inicio || undefined, fim,
        premio: valor, formaPagamento: pagamento, camposProduto: extras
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
      <label style={rotulo}>
        Seguradora ou operadora
        <input value={seguradora} onChange={(e) => setSeguradora(e.target.value)} style={campo} />
      </label>
      <label style={rotulo}>
        Número da apólice
        <input value={apolice} onChange={(e) => setApolice(e.target.value)} style={campo} />
      </label>
      <label style={rotulo}>
        Início da vigência
        <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} style={campo} />
      </label>
      <label style={rotulo}>
        Fim da vigência
        <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} style={campo} />
      </label>
      <label style={rotulo}>
        Prêmio (R$)
        <input inputMode="decimal" value={premio} onChange={(e) => setPremio(e.target.value)} style={campo} />
      </label>
      <label style={rotulo}>
        Forma de pagamento
        <input value={pagamento} onChange={(e) => setPagamento(e.target.value)} style={campo} />
      </label>

      <fieldset key={produto} style={{ border: '1px solid #E5DFD6', borderRadius: 10, padding: 16, display: 'flex', flexDirection: 'column', gap: 16, margin: 0 }}>
        <legend style={{ fontSize: 15, fontWeight: 700, color: '#004182', padding: '0 6px' }}>
          Dados de {PRODUTOS.find((p) => p.id === produto)!.rotulo}
        </legend>
        {CAMPOS_PRODUTO[produto].map((c) => {
          const valor = extras[c.chave] ?? ''
          const mudar = (v: string) => setExtras((x) => ({ ...x, [c.chave]: v }))
          const nome = c.obrigatorio ? `${c.rotulo} (obrigatório)` : c.rotulo
          return (
            <label key={c.chave} style={rotulo}>
              {nome}
              {c.tipo === 'opcoes' ? (
                <select value={valor} onChange={(e) => mudar(e.target.value)} style={campo}>
                  <option value="">Escolha…</option>
                  {c.opcoes!.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </select>
              ) : (
                <input
                  type={c.tipo === 'data' ? 'date' : c.tipo === 'numero' ? 'number' : 'text'}
                  value={valor}
                  onChange={(e) => mudar(e.target.value)}
                  style={campo}
                />
              )}
            </label>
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
