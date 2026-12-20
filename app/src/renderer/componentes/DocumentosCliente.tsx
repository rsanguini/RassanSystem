import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import { TIPOS_DOCUMENTO, type Documento } from '@/shared/tipos'
import { Botao } from './Botao'
import { FormAnexarPdf, nomeDoArquivo } from './FormAnexarPdf'
import { limparErro } from './FormContrato'

const cartao: CSSProperties = { background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }

export function DocumentosCliente({ clienteId }: { clienteId: number }) {
  const [docs, setDocs] = useState<Documento[] | null>(null)
  const [erro, setErro] = useState('')
  const [anexando, setAnexando] = useState(false)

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
    setAnexando(true)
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
        <FormAnexarPdf
          clienteId={clienteId}
          aoGuardar={() => { setAnexando(false); carregar() }}
          aoCancelar={() => { setAnexando(false); setErro('') }}
        />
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
