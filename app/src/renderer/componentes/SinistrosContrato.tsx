import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { dataBR } from '@/shared/data'
import { PRODUTOS, type ContratoFicha, type Documento, type Sinistro } from '@/shared/tipos'
import { useHoje } from '../useHoje'
import { Botao } from './Botao'
import { FormAnexarPdf, nomeDoArquivo } from './FormAnexarPdf'
import { limparErro } from './FormContrato'
import { ControleSituacaoSinistro, SeloSituacaoSinistro } from './SituacaoSinistro'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%', boxSizing: 'border-box' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
const linkPdf: CSSProperties = { background: 'none', border: 0, padding: '0 4px', minHeight: 44, fontSize: 15, color: '#004182', cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit', textAlign: 'left', wordBreak: 'break-all' }

const nomeProduto = (id: string) => PRODUTOS.find((p) => p.id === id)?.rotulo ?? id

function FormSinistro({ contratoId, aoSalvar, aoCancelar }: { contratoId: number; aoSalvar: () => void; aoCancelar: () => void }) {
  const hoje = useHoje()
  const [data, setData] = useState(hoje)
  const [tipo, setTipo] = useState('')
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (!data) return setErro('Informe a data do sinistro.')
    if (!tipo.trim()) return setErro('Informe o tipo do sinistro.')
    setSalvando(true)
    try {
      await window.api.abrirSinistro({ contratoId, data, tipo: tipo.trim(), ...(descricao.trim() ? { descricao: descricao.trim() } : {}) })
      aoSalvar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível registrar o sinistro.'))
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={(e) => void guardar(e)} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12, borderTop: '1px solid #E5DFD6', paddingTop: 14 }}>
      <strong>Registrar sinistro</strong>
      <label style={rotulo}>Data do sinistro
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={campo} />
      </label>
      <label style={rotulo}>Tipo do sinistro
        <input value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Ex.: colisão, roubo, incêndio" style={campo} />
      </label>
      <label style={rotulo}>Descrição (opcional)
        <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} style={{ ...campo, height: 'auto', padding: 14, resize: 'vertical' }} />
      </label>
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Botao type="submit" disabled={salvando}>Guardar sinistro</Botao>
        <Botao variante="secundario" onClick={aoCancelar}>Cancelar</Botao>
      </div>
    </form>
  )
}

function LinhaSinistro({ sinistro, contrato, clienteId, aoMudar }: {
  sinistro: Sinistro; contrato: ContratoFicha; clienteId: number; aoMudar: () => void
}) {
  const [docs, setDocs] = useState<Documento[]>([])
  const [anexando, setAnexando] = useState(false)
  const [erro, setErro] = useState('')
  const nome = `${sinistro.tipo} de ${dataBR(sinistro.data)}`

  const carregarDocs = useCallback(() => {
    window.api.listarDocumentosSinistro(sinistro.id).then(setDocs).catch(() => setErro('Não foi possível carregar os PDFs do sinistro.'))
  }, [sinistro.id])
  useEffect(carregarDocs, [carregarDocs])

  async function mudar(s: Sinistro['situacao']) {
    setErro('')
    try {
      await window.api.mudarSituacaoSinistro(sinistro.id, s)
      aoMudar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível mudar a situação do sinistro.'))
    }
  }

  async function abrir(d: Documento) {
    setErro('')
    try {
      await window.api.abrirPdf(d.id)
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível abrir o PDF.'))
    }
  }

  return (
    <li style={{ border: '1px solid #E5DFD6', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 8, listStyle: 'none' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <strong style={{ fontSize: 15 }}>{sinistro.tipo}</strong>
        <span style={{ fontSize: 15, color: '#5B6672' }}>Ocorrido em {dataBR(sinistro.data)}</span>
        <SeloSituacaoSinistro situacao={sinistro.situacao} />
      </div>
      {sinistro.descricao && <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{sinistro.descricao}</p>}
      <ControleSituacaoSinistro rotulo={`Situação do sinistro ${nome}`} situacao={sinistro.situacao} aoMudar={(s) => void mudar(s)} />
      {docs.length > 0 && (
        <ul style={{ margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
          {docs.map((d) => (
            <li key={d.id} style={{ listStyle: 'none' }}>
              <button type="button" aria-label={`Abrir PDF ${nomeDoArquivo(d.caminhoRelativo)}`} onClick={() => void abrir(d)} style={linkPdf}>
                {nomeDoArquivo(d.caminhoRelativo)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {anexando ? (
        <FormAnexarPdf
          clienteId={clienteId}
          sinistroId={sinistro.id}
          seguradoraInicial={contrato.seguradora}
          aoGuardar={() => { setAnexando(false); carregarDocs() }}
          aoCancelar={() => setAnexando(false)}
        />
      ) : (
        <div><Botao variante="secundario" aria-label={`Anexar PDF ao sinistro ${nome}`} onClick={() => setAnexando(true)}>Anexar PDF</Botao></div>
      )}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
    </li>
  )
}

/** Subseção "Sinistros" de um contrato na ficha: lista, situação, PDFs e "Registrar sinistro" (contrato ativo ou cancelado). */
export function SinistrosContrato({ contrato, clienteId }: { contrato: ContratoFicha; clienteId: number }) {
  const [lista, setLista] = useState<Sinistro[] | null>(null)
  const [erro, setErro] = useState('')
  const [novo, setNovo] = useState(false)

  const carregar = useCallback(() => {
    window.api.listarSinistrosDoContrato(contrato.id).then((l) => { setLista(l); setErro('') })
      .catch(() => setErro('Não foi possível carregar os sinistros.'))
  }, [contrato.id])
  useEffect(carregar, [carregar])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid #E5DFD6', paddingTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 15 }}>Sinistros</strong>
        {!novo && (
          <Botao variante="secundario" aria-label={`Registrar sinistro — ${nomeProduto(contrato.produto)} ${contrato.seguradora}`} onClick={() => setNovo(true)}>
            Registrar sinistro
          </Botao>
        )}
      </div>
      {novo && <FormSinistro contratoId={contrato.id} aoSalvar={() => { setNovo(false); carregar() }} aoCancelar={() => setNovo(false)} />}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
      {lista && lista.length === 0 && !novo && <p style={{ margin: 0, color: '#5B6672', fontSize: 15 }}>Nenhum sinistro registrado neste contrato.</p>}
      {lista && lista.length > 0 && (
        <ul style={{ margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {lista.map((s) => <LinhaSinistro key={s.id} sinistro={s} contrato={contrato} clienteId={clienteId} aoMudar={carregar} />)}
        </ul>
      )}
    </div>
  )
}
