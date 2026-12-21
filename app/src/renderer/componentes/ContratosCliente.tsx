import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { exibirDocumento, exibirPlaca } from '@/shared/campos'
import { dataBR, hojeISO } from '@/shared/data'
import type { FaixaVencimento } from '@/shared/dominio'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import { PRODUTOS, type Beneficiario, type ContratoFicha } from '@/shared/tipos'
import { Botao } from './Botao'
import { Confirmar } from './Confirmar'
import { FormContrato, limparErro } from './FormContrato'
import { SinistrosContrato } from './SinistrosContrato'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
const LIMITE_BENEFICIARIOS = 4

const nomeProduto = (id: string) => PRODUTOS.find((p) => p.id === id)?.rotulo ?? id
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function textoSelo(c: ContratoFicha): { classe: string; texto: string } {
  if (c.situacao === 'cancelado') return { classe: 'selo selo-cancelado', texto: 'Cancelado' }
  const faixa: FaixaVencimento = c.faixa
  const classe = `selo selo-${faixa}`
  if (c.dias < 0) return { classe, texto: `Vencido há ${-c.dias} ${-c.dias === 1 ? 'dia' : 'dias'}` }
  if (c.dias === 0) return { classe, texto: 'Vence hoje' }
  if (c.dias === 1) return { classe, texto: 'Vence amanhã' }
  return { classe, texto: `Vence em ${c.dias} dias` }
}

function Beneficiarios({ contrato, aoMudar }: { contrato: ContratoFicha; aoMudar: () => void }) {
  const [lista, setLista] = useState<Beneficiario[]>([])
  const [todos, setTodos] = useState(false)
  const [adicionando, setAdicionando] = useState(false)
  const [nome, setNome] = useState('')
  const [nascimento, setNascimento] = useState('')
  const [parentesco, setParentesco] = useState('titular')
  const [erro, setErro] = useState('')
  const [saindo, setSaindo] = useState<Beneficiario | null>(null)
  const [dataSaida, setDataSaida] = useState(hojeISO())

  const carregar = useCallback(() => {
    window.api.listarBeneficiarios(contrato.id).then(setLista).catch(() => setErro('Não foi possível carregar os beneficiários.'))
  }, [contrato.id])
  useEffect(carregar, [carregar])

  async function adicionar() {
    setErro('')
    if (!nome.trim()) return setErro('Informe o nome do beneficiário.')
    try {
      await window.api.adicionarBeneficiario(contrato.id, { nome, nascimento: nascimento || undefined, parentesco })
      setNome(''); setNascimento(''); setParentesco('titular'); setAdicionando(false)
      carregar(); aoMudar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível adicionar.'))
    }
  }

  async function darSaida() {
    if (!saindo) return
    const alvo = saindo
    setSaindo(null)
    try {
      await window.api.darSaidaBeneficiario(alvo.id, dataSaida)
      carregar(); aoMudar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível registrar a saída.'))
    }
  }

  const visiveis = todos ? lista : lista.slice(0, LIMITE_BENEFICIARIOS)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 6 }}>
      <strong style={{ fontSize: 15 }}>Beneficiários · {contrato.vidasAtivas ?? 0} {contrato.vidasAtivas === 1 ? 'vida ativa' : 'vidas ativas'}</strong>
      {lista.length > 0 && (
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 15 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#5B6672' }}>
              <th scope="col">Nome</th><th scope="col">Nascimento</th><th scope="col">Vínculo</th><th scope="col">Entrada</th><th scope="col">Saída</th><th scope="col"></th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((b) => (
              <tr key={b.id} style={{ borderTop: '1px solid #E5DFD6', opacity: b.saida ? 0.6 : 1 }}>
                <td style={{ padding: '8px 4px' }}>{b.nome}</td>
                <td>{b.nascimento ? dataBR(b.nascimento) : '—'}</td>
                <td>{b.parentesco ?? '—'}</td>
                <td>{b.entrada ? dataBR(b.entrada) : '—'}</td>
                <td>{b.saida ? dataBR(b.saida) : '—'}</td>
                <td>
                  {!b.saida && (
                    <Botao variante="secundario" style={{ minHeight: 44 }} onClick={() => { setDataSaida(hojeISO()); setSaindo(b) }}>
                      Dar saída {b.nome}
                    </Botao>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {lista.length > LIMITE_BENEFICIARIOS && (
        <div>
          <Botao variante="secundario" onClick={() => setTodos((t) => !t)}>
            {todos ? 'Mostrar menos' : `Ver todos (${lista.length})`}
          </Botao>
        </div>
      )}
      {adicionando ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={rotulo}>Nome do beneficiário
            <input value={nome} onChange={(e) => setNome(e.target.value)} style={campo} />
          </label>
          <label style={rotulo}>Nascimento
            <input type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} style={campo} />
          </label>
          <label style={rotulo}>Vínculo
            <select value={parentesco} onChange={(e) => setParentesco(e.target.value)} style={campo}>
              <option value="titular">Titular</option>
              <option value="dependente">Dependente</option>
            </select>
          </label>
          <div style={{ display: 'flex', gap: 12 }}>
            <Botao onClick={() => void adicionar()}>Adicionar beneficiário</Botao>
            <Botao variante="secundario" onClick={() => { setAdicionando(false); setErro('') }}>Cancelar</Botao>
          </div>
        </div>
      ) : (
        <div><Botao variante="secundario" onClick={() => setAdicionando(true)}>Novo beneficiário</Botao></div>
      )}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      <Confirmar
        aberto={saindo !== null}
        titulo="Dar saída ao beneficiário?"
        mensagem={saindo ? `${saindo.nome} deixa de contar nas vidas ativas. O registro continua na lista.` : ''}
        rotuloConfirmar="Sim, dar saída"
        varianteConfirmar="primario"
        confirmarDesabilitado={!dataSaida}
        aoConfirmar={() => void darSaida()}
        aoCancelar={() => setSaindo(null)}
      >
        <label style={rotulo}>Data da saída
          <input data-foco-inicial type="date" value={dataSaida} onChange={(e) => setDataSaida(e.target.value)} style={campo} />
        </label>
      </Confirmar>
    </div>
  )
}

/** Seção "Contratos" da ficha do cliente: lista com selos, novo contrato, cancelar e reativar. */
export function ContratosCliente({ clienteId }: { clienteId: number }) {
  const [contratos, setContratos] = useState<ContratoFicha[]>([])
  const [carregado, setCarregado] = useState(false)
  const [novo, setNovo] = useState(false)
  const [erro, setErro] = useState('')
  const [cancelando, setCancelando] = useState<ContratoFicha | null>(null)
  const [motivo, setMotivo] = useState('')
  const [data, setData] = useState(hojeISO())

  const carregar = useCallback(() => {
    window.api
      .listarContratos(clienteId, hojeISO())
      .then((l) => { setContratos(l); setCarregado(true) })
      .catch(() => { setErro('Não foi possível carregar os contratos.'); setCarregado(true) })
  }, [clienteId])
  useEffect(carregar, [carregar])

  function abrirCancelar(c: ContratoFicha) {
    setMotivo(''); setData(hojeISO()); setCancelando(c)
  }

  async function cancelar() {
    if (!cancelando) return
    const alvo = cancelando
    setCancelando(null)
    try {
      await window.api.cancelarContrato(alvo.id, data, motivo.trim())
      setErro(''); carregar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível cancelar o contrato.'))
    }
  }

  async function reativar(c: ContratoFicha) {
    try {
      await window.api.reativarContrato(c.id)
      setErro(''); carregar()
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível reativar o contrato.'))
    }
  }

  return (
    <div style={{ background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: 18 }}>Contratos</h3>
        {!novo && <Botao onClick={() => setNovo(true)}>Novo contrato</Botao>}
      </div>
      {novo && (
        <FormContrato
          clienteId={clienteId}
          aoSalvar={() => { setNovo(false); carregar() }}
          aoCancelar={() => setNovo(false)}
        />
      )}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      {carregado && contratos.length === 0 && !novo && <p style={{ margin: 0, color: '#5B6672' }}>Nenhum contrato cadastrado.</p>}
      {contratos.map((c) => {
        const selo = textoSelo(c)
        const extras = CAMPOS_PRODUTO[c.produto]
          .map((d) => ({ d, v: c.camposProduto[d.chave] }))
          .filter((x) => x.v)
        return (
          <article
            key={c.id}
            aria-label={`Contrato ${nomeProduto(c.produto)} ${c.seguradora}`}
            style={{ border: '1px solid #E5DFD6', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <strong style={{ fontSize: 17 }}>{nomeProduto(c.produto)} · {c.seguradora}</strong>
              <span className={selo.classe}>{selo.texto}</span>
            </div>
            <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.6 }}>
              {c.numeroApolice ? `Apólice ${c.numeroApolice} · ` : ''}
              {c.inicio ? `${dataBR(c.inicio)} a ` : 'Até '}{dataBR(c.fim)}
              {c.premio != null ? ` · ${brl(c.premio)}` : ''}
              {c.formaPagamento ? ` · ${c.formaPagamento}` : ''}
            </p>
            {extras.length > 0 && (
              <p style={{ margin: 0, lineHeight: 1.6 }}>
                {extras.map(({ d, v }) => {
                  const op = d.opcoes?.find((o) => o.valor === v)?.rotulo
                  return `${d.rotulo}: ${op ?? (d.tipo === 'data' ? dataBR(v) : d.chave === 'placa' ? exibirPlaca(v) : d.chave === 'cnpj' ? exibirDocumento(v) : v)}`
                }).join(' · ')}
              </p>
            )}
            {c.situacao === 'cancelado' && (
              <p style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>
                Cancelado em {c.canceladoEm ? dataBR(c.canceladoEm) : '—'}: {c.motivoCancelamento}
              </p>
            )}
            {c.produto === 'convenios_saude' && c.camposProduto.tipo_plano === 'empresarial' && (
              <Beneficiarios contrato={c} aoMudar={carregar} />
            )}
            <SinistrosContrato contrato={c} clienteId={clienteId} />
            <div style={{ display: 'flex', gap: 12 }}>
              {c.situacao === 'ativo' ? (
                <Botao variante="perigo" onClick={() => abrirCancelar(c)}>Cancelar contrato</Botao>
              ) : (
                <Botao variante="secundario" onClick={() => void reativar(c)}>Reativar</Botao>
              )}
            </div>
          </article>
        )
      })}
      <Confirmar
        aberto={cancelando !== null}
        titulo="Cancelar este contrato?"
        mensagem="O contrato não é apagado: fica na lista como cancelado, com a data e o motivo, e pode ser reativado."
        rotuloConfirmar="Sim, cancelar contrato"
        confirmarDesabilitado={!motivo.trim() || !data}
        aoConfirmar={() => void cancelar()}
        aoCancelar={() => setCancelando(null)}
      >
        <label style={rotulo}>Motivo do cancelamento
          <input data-foco-inicial value={motivo} onChange={(e) => setMotivo(e.target.value)} style={campo} />
        </label>
        <label style={rotulo}>Data do cancelamento
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={campo} />
        </label>
      </Confirmar>
    </div>
  )
}
