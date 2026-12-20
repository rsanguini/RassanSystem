import { useEffect, useState, type CSSProperties } from 'react'
import { hojeISO } from '@/shared/data'
import { SEGURADORAS } from '@/shared/seguradoras'
import { PRODUTOS, TIPOS_DOCUMENTO, type ContratoFicha, type TipoDocumento } from '@/shared/tipos'
import { Botao } from './Botao'
import { limparErro } from './FormContrato'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }

export const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).pop() ?? caminho
const nomeProduto = (id: string) => PRODUTOS.find((p) => p.id === id)?.rotulo ?? id

export interface FormAnexarPdfProps {
  clienteId: number
  /** PDF de uma cotação: tipo "Cotação" já escolhido, sem escolha de contrato */
  cotacaoId?: number
  /** PDF de um sinistro: tipo "Outro" fixo, sem escolha de contrato (o contrato é o do sinistro) */
  sinistroId?: number
  /** preenche a seguradora (ex.: a do contrato do sinistro) */
  seguradoraInicial?: string
  aoGuardar: () => void
  aoCancelar: () => void
}

/** Escolher PDF, tipo, data e seguradora; guarda pela API (copia o arquivo para a pasta do cliente). */
export function FormAnexarPdf({ clienteId, cotacaoId, sinistroId, seguradoraInicial = '', aoGuardar, aoCancelar }: FormAnexarPdfProps) {
  const [contratos, setContratos] = useState<ContratoFicha[]>([])
  const [erro, setErro] = useState('')
  const [origem, setOrigem] = useState('')
  const [tipo, setTipo] = useState<TipoDocumento>(cotacaoId !== undefined ? 'cotacao' : sinistroId !== undefined ? 'outro' : 'apolice')
  const [data, setData] = useState(hojeISO())
  const [seguradora, setSeguradora] = useState(seguradoraInicial)
  const [contratoId, setContratoId] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (cotacaoId !== undefined || sinistroId !== undefined) return
    window.api.listarContratos(clienteId, hojeISO()).then(setContratos).catch(() => {
      setContratos([])
      setErro('Não foi possível carregar os contratos.')
    })
  }, [clienteId, cotacaoId, sinistroId])

  async function escolher() {
    setErro('')
    try {
      const c = await window.api.escolherPdf()
      if (c) setOrigem(c)
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível escolher o arquivo.'))
    }
  }

  async function guardar() {
    setErro('')
    if (!origem) return setErro('Escolha o arquivo PDF.')
    if (!data) return setErro('Informe a data do documento.')
    setSalvando(true)
    try {
      await window.api.anexarPdf({
        clienteId, origem, tipo, data, seguradora: seguradora.trim(),
        contratoId: contratoId ? Number(contratoId) : undefined,
        ...(cotacaoId !== undefined ? { cotacaoId } : {}),
        ...(sinistroId !== undefined ? { sinistroId } : {})
      })
      aoGuardar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível guardar o PDF.'))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); void guardar() }}
      noValidate
      style={{ display: 'flex', flexDirection: 'column', gap: 14, borderTop: '1px solid #E5DFD6', paddingTop: 16 }}
    >
      <strong>Anexar PDF</strong>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <Botao variante="secundario" onClick={() => void escolher()}>Escolher PDF</Botao>
        <span>{origem ? nomeDoArquivo(origem) : 'Nenhum arquivo escolhido'}</span>
      </div>
      {sinistroId === undefined && (
        <label style={rotulo}>
          Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDocumento)} style={campo}>
            {(Object.keys(TIPOS_DOCUMENTO) as TipoDocumento[]).map((t) => (
              <option key={t} value={t}>{TIPOS_DOCUMENTO[t]}</option>
            ))}
          </select>
        </label>
      )}
      <label style={rotulo}>
        Data do documento
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={campo} />
      </label>
      <label style={rotulo}>
        Seguradora
        <input list="seguradoras-conhecidas" value={seguradora} onChange={(e) => setSeguradora(e.target.value)} style={campo} />
        <datalist id="seguradoras-conhecidas">
          {SEGURADORAS.map((s) => <option key={s} value={s} />)}
        </datalist>
      </label>
      {cotacaoId === undefined && sinistroId === undefined && (
        <label style={rotulo}>
          Contrato (opcional)
          <select value={contratoId} onChange={(e) => setContratoId(e.target.value)} style={campo}>
            <option value="">Nenhum (documento geral)</option>
            {contratos.map((c) => (
              <option key={c.id} value={c.id}>
                {nomeProduto(c.produto)} · {c.seguradora}{c.camposProduto.placa ? ` · ${c.camposProduto.placa}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Botao type="submit" disabled={salvando}>Guardar PDF</Botao>
        <Botao variante="secundario" onClick={aoCancelar}>Cancelar</Botao>
      </div>
    </form>
  )
}
