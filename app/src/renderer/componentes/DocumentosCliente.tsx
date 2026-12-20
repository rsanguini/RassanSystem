import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { dataBR, hojeISO } from '@/shared/data'
import { SEGURADORAS } from '@/shared/seguradoras'
import { PRODUTOS, TIPOS_DOCUMENTO, type ContratoFicha, type Documento, type TipoDocumento } from '@/shared/tipos'
import { Botao } from './Botao'
import { limparErro } from './FormContrato'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
const cartao: CSSProperties = { background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }

const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).pop() ?? caminho
const nomeProduto = (id: string) => PRODUTOS.find((p) => p.id === id)?.rotulo ?? id

export function DocumentosCliente({ clienteId }: { clienteId: number }) {
  const [docs, setDocs] = useState<Documento[] | null>(null)
  const [contratos, setContratos] = useState<ContratoFicha[]>([])
  const [erro, setErro] = useState('')
  const [anexando, setAnexando] = useState(false)
  const [origem, setOrigem] = useState('')
  const [tipo, setTipo] = useState<TipoDocumento>('apolice')
  const [data, setData] = useState(hojeISO())
  const [seguradora, setSeguradora] = useState('')
  const [contratoId, setContratoId] = useState('')
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(() => {
    window.api
      .listarDocumentos(clienteId)
      .then(setDocs)
      .catch(() => {
        setDocs([])
        setErro('Não foi possível carregar os documentos.')
      })
  }, [clienteId])
  useEffect(carregar, [carregar])

  function abrirForm() {
    setErro('')
    setOrigem('')
    setTipo('apolice')
    setData(hojeISO())
    setSeguradora('')
    setContratoId('')
    setAnexando(true)
    window.api.listarContratos(clienteId, hojeISO()).then(setContratos).catch(() => {
      setContratos([])
      setErro('Não foi possível carregar os contratos.')
    })
  }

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
        contratoId: contratoId ? Number(contratoId) : undefined
      })
      setAnexando(false)
      carregar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível guardar o PDF.'))
    } finally {
      setSalvando(false)
    }
  }

  async function abrir(fn: () => Promise<void>, padrao: string) {
    setErro('')
    try {
      await fn()
    } catch (err) {
      setErro(limparErro(err, padrao))
    }
  }

  return (
    <div style={cartao}>
      <h3 style={{ margin: 0, fontSize: 18 }}>Documentos</h3>
      {docs && docs.length === 0 && <p style={{ margin: 0, color: '#5B6672' }}>Nenhum PDF guardado ainda.</p>}
      {docs && docs.length > 0 && (
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 15 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#5B6672' }}>
              <th scope="col">Data</th><th scope="col">Tipo</th><th scope="col">Seguradora</th><th scope="col">Arquivo</th><th scope="col">
                <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id} style={{ borderTop: '1px solid #E5DFD6' }}>
                <td>{d.data ? dataBR(d.data) : ''}</td>
                <td>{TIPOS_DOCUMENTO[d.tipo]}</td>
                <td>{d.seguradora ?? ''}</td>
                <td style={{ wordBreak: 'break-all' }}>{nomeDoArquivo(d.caminhoRelativo)}</td>
                <td>
                  <Botao
                    variante="secundario"
                    aria-label={`Abrir PDF ${nomeDoArquivo(d.caminhoRelativo)}`}
                    onClick={() => void abrir(() => window.api.abrirPdf(d.id), 'Não foi possível abrir o PDF.')}
                  >
                    Abrir PDF
                  </Botao>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {anexando && (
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
          <label style={rotulo}>
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDocumento)} style={campo}>
              {(Object.keys(TIPOS_DOCUMENTO) as TipoDocumento[]).map((t) => (
                <option key={t} value={t}>{TIPOS_DOCUMENTO[t]}</option>
              ))}
            </select>
          </label>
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
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Botao type="submit" disabled={salvando}>Guardar PDF</Botao>
            <Botao variante="secundario" onClick={() => { setAnexando(false); setErro('') }}>Cancelar</Botao>
          </div>
        </form>
      )}

      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {!anexando && <Botao onClick={abrirForm}>Anexar PDF</Botao>}
        <Botao variante="secundario" onClick={() => void abrir(() => window.api.abrirPastaCliente(clienteId), 'Não foi possível abrir a pasta.')}>
          Abrir pasta do cliente
        </Botao>
      </div>
    </div>
  )
}
