import { useState, type CSSProperties } from 'react'
import type { PlanoImportacao, ResultadoImportacao } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { limparErro } from '../componentes/FormContrato'

const cartao: CSSProperties = {
  background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '20px 24px',
  display: 'flex', flexDirection: 'column', gap: 14, fontSize: 16, lineHeight: 1.5
}
const linhaBotoes: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }
const erroEstilo: CSSProperties = { margin: 0, color: '#A4261C', fontWeight: 600 }
const lista: CSSProperties = { margin: 0, paddingLeft: 22, overflowWrap: 'anywhere' }
const botao: CSSProperties = { minHeight: 48 }

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function Importar() {
  const [orcamentos, setOrcamentos] = useState<string | null>(null)
  const [boletos, setBoletos] = useState<string | null>(null)
  const [conferido, setConferido] = useState<{ token: string; plano: PlanoImportacao } | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  async function escolher(qual: 'orcamentos' | 'boletos') {
    setErro('')
    try {
      const c = await window.api.escolherPastaImportacao(qual)
      if (c === null) return
      if (qual === 'orcamentos') setOrcamentos(c)
      else setBoletos(c)
      setConferido(null) // mudou a pasta: a conferência anterior não vale mais
      setResultado(null)
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível escolher a pasta.'))
    }
  }

  async function conferir() {
    setOcupado(true)
    setErro('')
    setResultado(null)
    try {
      setConferido(await window.api.analisarImportacao())
    } catch (e) {
      setConferido(null)
      setErro(limparErro(e, 'Não foi possível ler as pastas.'))
    } finally {
      setOcupado(false)
    }
  }

  async function importar() {
    if (!conferido) return
    setOcupado(true)
    setErro('')
    try {
      setResultado(await window.api.executarImportacao(conferido.token))
      setConferido(null) // o código vale uma vez só
    } catch (e) {
      setConferido(null)
      setErro(limparErro(e, 'A importação falhou.'))
    } finally {
      setOcupado(false)
    }
  }

  const plano = conferido?.plano
  const totalPdfs = plano ? plano.clientes.reduce((n, c) => n + c.pdfs.length, 0) : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 860 }}>
      <div style={cartao}>
        <p style={{ margin: 0, fontWeight: 600 }}>
          Nada será apagado ou movido dos originais: o sistema só copia os PDFs para as pastas dos clientes.
        </p>
        <p style={{ margin: 0, color: '#5B6672' }}>
          Escolha a pasta <strong>Orçamentos</strong> e a pasta <strong>Boletos</strong> (uma subpasta por cliente). Antes de
          copiar, você confere a lista. Faça isso só depois de testar o backup e a restauração.
        </p>
        <div style={linhaBotoes}>
          <Botao variante="secundario" style={botao} onClick={() => void escolher('orcamentos')} disabled={ocupado} aria-label="Escolher pasta de Orçamentos">
            Escolher pasta de Orçamentos
          </Botao>
          <span style={{ overflowWrap: 'anywhere' }}>{orcamentos ?? 'Nenhuma pasta escolhida'}</span>
        </div>
        <div style={linhaBotoes}>
          <Botao variante="secundario" style={botao} onClick={() => void escolher('boletos')} disabled={ocupado} aria-label="Escolher pasta de Boletos">
            Escolher pasta de Boletos
          </Botao>
          <span style={{ overflowWrap: 'anywhere' }}>{boletos ?? 'Nenhuma pasta escolhida'}</span>
        </div>
        <div style={linhaBotoes}>
          <Botao style={botao} onClick={() => void conferir()} disabled={!orcamentos || !boletos || ocupado}>
            Conferir
          </Botao>
        </div>
      </div>

      {erro && <p role="alert" style={erroEstilo}>{erro}</p>}

      {plano && (
        <div style={cartao}>
          <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Confira antes de importar</h2>
          <p style={{ margin: 0 }}>
            Serão importados {plural(plano.clientes.length, 'cliente', 'clientes')} e {plural(totalPdfs, 'PDF', 'PDFs')}.
            Clientes que já existem no sistema não são duplicados, e PDFs que já estão neles são pulados.
            Clientes novos ficam com o telefone &quot;Não informado&quot; até você preencher.
          </p>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 16 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid #E5DFD6' }}>
                <th style={{ padding: '8px 12px 8px 0' }}>Cliente</th>
                <th style={{ padding: 8 }}>Cotações</th>
                <th style={{ padding: 8 }}>Boletos</th>
              </tr>
            </thead>
            <tbody>
              {plano.clientes.map((c) => (
                <tr key={c.nome} style={{ borderBottom: '1px solid #EFEAE2' }}>
                  <td style={{ padding: '8px 12px 8px 0' }}>{c.nome}</td>
                  <td style={{ padding: 8 }}>{c.pdfs.filter((p) => p.tipo === 'cotacao').length}</td>
                  <td style={{ padding: 8 }}>{c.pdfs.filter((p) => p.tipo === 'boleto').length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {plano.ignorados.length > 0 && (
            <div>
              <p style={{ margin: '0 0 6px', fontWeight: 600 }}>
                {plural(plano.ignorados.length, 'item fica', 'itens ficam')} de fora (não é PDF, é atalho, está solto ou ilegível):
              </p>
              <ul style={lista}>
                {plano.ignorados.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          <div style={linhaBotoes}>
            <Botao style={botao} onClick={() => void importar()} disabled={ocupado}>
              {ocupado ? 'Importando…' : 'Importar agora'}
            </Botao>
          </div>
        </div>
      )}

      {resultado && (
        <div role="status" style={cartao}>
          <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Importação concluída</h2>
          <p style={{ margin: 0 }}>
            {plural(resultado.clientes, 'cliente novo', 'clientes novos')} e {plural(resultado.pdfs, 'PDF copiado', 'PDFs copiados')}.
            {resultado.repetidos > 0 && ` ${plural(resultado.repetidos, 'PDF já estava', 'PDFs já estavam')} no sistema e foi pulado.`}
          </p>
          {resultado.naLixeira.length > 0 && (
            <p style={{ margin: 0 }}>
              Ficaram de fora porque estão na Lixeira (restaure o cliente e importe de novo, se quiser): {resultado.naLixeira.join(', ')}.
            </p>
          )}
          {resultado.falhas.length > 0 && (
            <div>
              <p style={{ ...erroEstilo, marginBottom: 6 }}>
                {plural(resultado.falhas.length, 'PDF não pôde ser copiado', 'PDFs não puderam ser copiados')}:
              </p>
              <ul style={lista}>
                {resultado.falhas.map((f) => (
                  <li key={f.origem}>
                    <span>{f.origem}</span>: {f.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p style={{ margin: 0, color: '#5B6672' }}>Os originais continuam como estavam. Rodar de novo não duplica nada.</p>
        </div>
      )}
    </div>
  )
}
