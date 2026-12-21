import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { exibirDocumento, exibirPlaca } from '@/shared/campos'
import { dataBR, hojeISO } from '@/shared/data'
import type { FaixaVencimento } from '@/shared/dominio'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import { PRODUTOS, type Beneficiario, type ContratoFicha, type TotaisSaude } from '@/shared/tipos'
import { Botao } from './Botao'
import { Confirmar } from './Confirmar'
import { FormContrato, lerPremio, limparErro } from './FormContrato'
import { SinistrosContrato } from './SinistrosContrato'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
/** planos de saúde: mostra até 10 vidas; o resto em "Ver todos" */
const LIMITE_BENEFICIARIOS = 10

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

interface DadosFormBeneficiario {
  nome: string
  parentesco: string
  nascimento: string
  entrada: string
  saida: string
  valor: string
}

const valorTexto = (v: number | null) => (v == null ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

/** Formulário de beneficiário (novo ou edição). A mensalidade é digitada em reais ("450,90"). */
function FormBeneficiario({ inicial, edicao, aoSalvar, aoCancelar }: {
  inicial: DadosFormBeneficiario
  edicao: boolean
  aoSalvar: (d: DadosFormBeneficiario & { valorMensal: number | null }) => Promise<void>
  aoCancelar: () => void
}) {
  const [d, setD] = useState(inicial)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const muda = (parte: Partial<DadosFormBeneficiario>) => setD((x) => ({ ...x, ...parte }))
  async function salvar() {
    setErro('')
    if (!d.nome.trim()) return setErro('Informe o nome do beneficiário.')
    const v = lerPremio(d.valor)
    if (v !== undefined && (!Number.isFinite(v) || v <= 0)) return setErro('Mensalidade: informe um valor maior que zero, com até 2 casas (ex.: 450,90).')
    setSalvando(true)
    try {
      await aoSalvar({ ...d, valorMensal: v ?? null })
    } catch (err) {
      setErro(limparErro(err, 'Não foi possível salvar o beneficiário.'))
    } finally {
      setSalvando(false)
    }
  }
  const grade: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }
  return (
    <div role="group" aria-label={edicao ? 'Editar beneficiário' : 'Novo beneficiário'} style={{ display: 'flex', flexDirection: 'column', gap: 12, background: '#fff', border: '1px solid #E5DFD6', borderRadius: 10, padding: 14 }}>
      <div style={grade}>
        <label style={rotulo}>Nome do beneficiário
          <input data-foco-inicial value={d.nome} onChange={(e) => muda({ nome: e.target.value })} style={campo} />
        </label>
        <label style={rotulo}>Vínculo
          <select value={d.parentesco} onChange={(e) => muda({ parentesco: e.target.value })} style={campo}>
            <option value="titular">Titular</option>
            <option value="dependente">Dependente</option>
          </select>
        </label>
        <label style={rotulo}>Mensalidade (R$)
          <input inputMode="decimal" placeholder="Ex.: 450,90" value={d.valor} onChange={(e) => muda({ valor: e.target.value })} style={campo} />
        </label>
        <label style={rotulo}>Nascimento
          <input type="date" value={d.nascimento} onChange={(e) => muda({ nascimento: e.target.value })} style={campo} />
        </label>
        <label style={rotulo}>Entrada no plano
          <input type="date" value={d.entrada} onChange={(e) => muda({ entrada: e.target.value })} style={campo} />
        </label>
        {edicao && inicial.saida && (
          <label style={rotulo}>Saída do plano
            <input type="date" value={d.saida} onChange={(e) => muda({ saida: e.target.value })} style={campo} />
          </label>
        )}
      </div>
      {!edicao && <span style={{ fontSize: 15, color: '#5B6672' }}>Sem data de entrada, vale o início do contrato.</span>}
      {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>{erro}</p>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <Botao disabled={salvando} onClick={() => void salvar()}>{edicao ? 'Salvar alterações' : 'Salvar beneficiário'}</Botao>
        <Botao variante="secundario" onClick={aoCancelar}>Cancelar</Botao>
      </div>
    </div>
  )
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Resumo do plano calculado no main (vidas ativas hoje, titulares/dependentes, mensalidade total). */
export function textoTotaisSaude(t: TotaisSaude): string {
  const partes = [plural(t.vidasAtivas, 'vida ativa', 'vidas ativas'), plural(t.titulares, 'titular', 'titulares'), plural(t.dependentes, 'dependente', 'dependentes')]
  if (t.mensalidade != null) partes.push(`Mensalidade total ${brl(t.mensalidade)}${t.origemMensalidade === 'premio' ? ' (prêmio do contrato)' : ''}`)
  else partes.push('Mensalidade não informada')
  if (t.vidasSemValor > 0 && t.origemMensalidade === 'vidas') partes.push(`${plural(t.vidasSemValor, 'vida', 'vidas')} sem valor`)
  return partes.join(' · ')
}

function Beneficiarios({ contrato, aoMudar }: { contrato: ContratoFicha; aoMudar: () => void }) {
  const [lista, setLista] = useState<Beneficiario[]>([])
  const [todos, setTodos] = useState(false)
  const [form, setForm] = useState<{ tipo: 'novo' } | { tipo: 'editar'; b: Beneficiario } | null>(null)
  const [erro, setErro] = useState('')
  const [saindo, setSaindo] = useState<Beneficiario | null>(null)
  const [dataSaida, setDataSaida] = useState(hojeISO())

  const carregar = useCallback(() => {
    window.api.listarBeneficiarios(contrato.id).then(setLista).catch(() => setErro('Não foi possível carregar os beneficiários.'))
  }, [contrato.id])
  useEffect(carregar, [carregar])

  async function salvar(d: DadosFormBeneficiario & { valorMensal: number | null }) {
    if (form?.tipo === 'editar') {
      const b = form.b
      await window.api.atualizarBeneficiario(b.id, {
        nome: d.nome, parentesco: d.parentesco, nascimento: d.nascimento || null, entrada: d.entrada || null,
        ...(b.saida ? { saida: d.saida || null } : {}), valorMensal: d.valorMensal
      })
    } else {
      await window.api.adicionarBeneficiario(contrato.id, {
        nome: d.nome, nascimento: d.nascimento || undefined, parentesco: d.parentesco,
        ...(d.entrada ? { entrada: d.entrada } : {}), ...(d.valorMensal != null ? { valorMensal: d.valorMensal } : {})
      })
    }
    setForm(null); setErro('')
    carregar(); aoMudar()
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

  const totais: TotaisSaude = contrato.totaisSaude ?? {
    vidasAtivas: contrato.vidasAtivas ?? 0, titulares: 0, dependentes: 0, mensalidade: null, origemMensalidade: null, vidasSemValor: 0
  }
  const visiveis = todos ? lista : lista.slice(0, LIMITE_BENEFICIARIOS)
  const celula: CSSProperties = { padding: '8px 6px', verticalAlign: 'middle' }
  const vazio: DadosFormBeneficiario = { nome: '', parentesco: 'titular', nascimento: '', entrada: '', saida: '', valor: '' }
  return (
    <section
      aria-label="Beneficiários e vidas"
      style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 6, background: '#F7F4EF', border: '1px solid #E5DFD6', borderLeft: '4px solid #A88E71', borderRadius: 12, padding: 16 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h4 style={{ margin: 0, fontSize: 17, color: '#004182' }}>Beneficiários e vidas</h4>
        {form === null && <Botao onClick={() => setForm({ tipo: 'novo' })}>Adicionar beneficiário</Botao>}
      </div>
      <p data-testid="totais-saude" style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#1B2733' }}>{textoTotaisSaude(totais)}</p>
      {form && (
        <FormBeneficiario
          key={form.tipo === 'editar' ? form.b.id : 'novo'}
          edicao={form.tipo === 'editar'}
          inicial={form.tipo === 'editar'
            ? { nome: form.b.nome, parentesco: form.b.parentesco?.toLowerCase() === 'dependente' ? 'dependente' : 'titular', nascimento: form.b.nascimento ?? '', entrada: form.b.entrada ?? '', saida: form.b.saida ?? '', valor: valorTexto(form.b.valorMensal) }
            : vazio}
          aoSalvar={salvar}
          aoCancelar={() => setForm(null)}
        />
      )}
      {lista.length === 0 && form === null && (
        <p style={{ margin: 0, color: '#5B6672' }}>Nenhum beneficiário cadastrado. Use “Adicionar beneficiário” para incluir titulares e dependentes.</p>
      )}
      {lista.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 15, background: '#fff', borderRadius: 8 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#5B6672' }}>
                <th scope="col" style={celula}>Nome</th><th scope="col" style={celula}>Vínculo</th><th scope="col" style={celula}>Nascimento</th>
                <th scope="col" style={celula}>Entrada</th><th scope="col" style={celula}>Saída</th>
                <th scope="col" style={{ ...celula, textAlign: 'right' }}>Mensalidade</th><th scope="col" aria-label="Ações" style={celula}></th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((b) => (
                <tr key={b.id} style={{ borderTop: '1px solid #E5DFD6', color: b.saida ? '#5B6672' : '#1B2733' }}>
                  <td style={{ ...celula, fontWeight: 600 }}>{b.nome}</td>
                  <td style={celula}>{b.parentesco ? b.parentesco[0].toUpperCase() + b.parentesco.slice(1) : '—'}</td>
                  <td style={celula}>{b.nascimento ? dataBR(b.nascimento) : '—'}</td>
                  <td style={celula}>{b.entrada ? dataBR(b.entrada) : '—'}</td>
                  <td style={celula}>{b.saida ? dataBR(b.saida) : '—'}</td>
                  <td style={{ ...celula, textAlign: 'right', whiteSpace: 'nowrap' }}>{b.valorMensal != null ? brl(b.valorMensal) : '—'}</td>
                  <td style={celula}>
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <Botao variante="secundario" style={{ padding: '0 12px' }} aria-label={`Editar ${b.nome}`} onClick={() => setForm({ tipo: 'editar', b })}>Editar</Botao>
                      {!b.saida && (
                        <Botao variante="secundario" style={{ padding: '0 12px', whiteSpace: 'nowrap' }} aria-label={`Dar saída ${b.nome}`} onClick={() => { setDataSaida(hojeISO()); setSaindo(b) }}>
                          Dar saída
                        </Botao>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista.length > LIMITE_BENEFICIARIOS && (
        <div>
          <Botao variante="secundario" onClick={() => setTodos((t) => !t)}>
            {todos ? 'Mostrar menos' : `Ver todos (${lista.length})`}
          </Botao>
        </div>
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
    </section>
  )
}

/** Seção "Contratos" da ficha do cliente: lista com selos, novo contrato, cancelar e reativar. */
export function ContratosCliente({ clienteId, focoContratoId = null }: { clienteId: number; focoContratoId?: number | null }) {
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
  // vindo de Planos de saúde: rola até o contrato pedido (uma vez, quando a lista chega)
  const rolou = useRef(false)
  useEffect(() => {
    if (!carregado || focoContratoId === null || rolou.current) return
    const el = document.getElementById(`contrato-${focoContratoId}`)
    if (!el) return
    rolou.current = true
    el.scrollIntoView?.({ block: 'start' })
    el.focus({ preventScroll: true })
  }, [carregado, focoContratoId, contratos])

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
            id={`contrato-${c.id}`}
            tabIndex={c.id === focoContratoId ? -1 : undefined}
            aria-label={`Contrato ${nomeProduto(c.produto)} ${c.seguradora}`}
            data-destaque={c.id === focoContratoId ? 'sim' : undefined}
            style={{
              border: c.id === focoContratoId ? '2px solid #A88E71' : '1px solid #E5DFD6', borderRadius: 12, padding: 18,
              display: 'flex', flexDirection: 'column', gap: 8, scrollMarginTop: 16, outline: 'none'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <strong style={{ fontSize: 17 }}>{nomeProduto(c.produto)} · {c.seguradora}</strong>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {c.situacao === 'ativo' && c.cancelamentoSolicitadoEm && (
                  <span style={{ background: '#FCEFD3', color: '#7A4B00', border: '1px solid #A88E71', borderRadius: 999, padding: '2px 10px', fontSize: 15, fontWeight: 700 }}>
                    Cancelamento solicitado
                  </span>
                )}
                <span className={selo.classe}>{selo.texto}</span>
              </span>
            </div>
            {c.situacao === 'ativo' && c.cancelamentoSolicitadoEm && (
              <p style={{ margin: 0, color: '#7A4B00', fontSize: 15 }}>
                Pedido em {dataBR(c.cancelamentoSolicitadoEm)}{c.cancelamentoPedidoMotivo ? `: ${c.cancelamentoPedidoMotivo}` : ''}. Confirme ou desista em Cancelamentos.
              </p>
            )}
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
            {c.produto === 'convenios_saude' && <Beneficiarios contrato={c} aoMudar={carregar} />}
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
