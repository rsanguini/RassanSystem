import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import {
  erroDocumento, erroEmail, erroTelefone, exibirDocumento, exibirTelefone, mascaraDocumento, mascaraTelefone, semContato, soDigitos
} from '@/shared/campos'
import type { Cliente, NovoCliente, TipoCliente } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { CampoMascarado } from '../componentes/CampoMascarado'
import { ContratosCliente } from '../componentes/ContratosCliente'
import { DocumentosCliente } from '../componentes/DocumentosCliente'
import { SeloSemContato } from '../componentes/SeloSemContato'
import { limparErro } from '../componentes/FormContrato'
import { Confirmar } from '../componentes/Confirmar'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
const cartao: CSSProperties = { background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }

const VAZIO: NovoCliente = { tipo: 'pessoa', nome: '', documento: '', telefone: '', email: '', observacao: '' }

type Aviso = { tipo: 'sucesso' | 'erro' | 'pendencias'; texto: string }
const ESTILO_AVISO: Record<Aviso['tipo'], CSSProperties> = {
  sucesso: { background: '#E3F3E8', color: '#1E6B3A', border: '1px solid #1E6B3A' },
  erro: { background: '#FBE5E3', color: '#A4261C', border: '1px solid #A4261C' },
  pendencias: { background: '#FCEFD3', color: '#7A4B00', border: '1px solid #A88E71' }
}

export interface FichaProps {
  /** null = cadastro de cliente novo */
  id: number | null
  aoVoltar: () => void
  aoSalvarNovo: (id: number) => void
  /** contrato a mostrar em destaque (rola até ele) */
  focoContratoId?: number | null
}

export function Ficha({ id, aoVoltar, aoSalvarNovo, focoContratoId = null }: FichaProps) {
  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [dados, setDados] = useState<NovoCliente>(VAZIO)
  /** o que cada campo mostrava ao abrir: só o que mudou em relação a isso é validado (dado legado abre e salva) */
  const [inicial, setInicial] = useState({ tipo: 'pessoa' as TipoCliente, documento: '', telefone: '', email: '' })
  const [carregando, setCarregando] = useState(id !== null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [tentou, setTentou] = useState(false)
  /** cliente acabou de ser criado: mostra o bloco "Próximo passo" */
  const [proximoPasso, setProximoPasso] = useState(false)
  const [duplicado, setDuplicado] = useState<Cliente | null>(null)
  /** dígitos do documento para os quais o aviso de duplicado já foi mostrado */
  const [avisado, setAvisado] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const carregadoId = useRef<number | null>(null)
  const avisoRef = useRef<HTMLDivElement>(null)

  function aplicar(c: Cliente) {
    carregadoId.current = c.id
    setCliente(c)
    const d = {
      tipo: c.tipo, nome: c.nome, documento: exibirDocumento(c.documento), telefone: exibirTelefone(c.telefone),
      email: c.email ?? '', observacao: c.observacao ?? ''
    }
    setDados(d)
    setInicial({ tipo: d.tipo, documento: d.documento, telefone: d.telefone, email: d.email })
  }

  useEffect(() => {
    if (id === null || carregadoId.current === id) return
    let ativo = true
    window.api
      .obterCliente(id)
      .then((c) => {
        if (!ativo) return
        if (c) aplicar(c)
        else setAviso({ tipo: 'erro', texto: 'Cliente não encontrado.' })
        setCarregando(false)
      })
      .catch(() => {
        if (!ativo) return
        setAviso({ tipo: 'erro', texto: 'Não foi possível abrir o cliente.' })
        setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [id])

  // o aviso de sucesso ou de erro recebe o foco; o de campos faltando deixa o foco no primeiro campo com erro
  useEffect(() => {
    if (aviso && aviso.tipo !== 'pendencias') avisoRef.current?.focus()
  }, [aviso])

  const mudar = (parcial: Partial<NovoCliente>) => setDados((d) => ({ ...d, ...parcial }))

  const telefone = dados.telefone ?? ''
  const email = dados.email ?? ''
  const documento = dados.documento ?? ''
  const tipoMudou = dados.tipo !== inicial.tipo
  const erros = {
    nome: dados.nome.trim() ? '' : 'Informe o nome.',
    documento: documento !== inicial.documento || tipoMudou ? erroDocumento(documento, dados.tipo) : '',
    telefone: telefone !== inicial.telefone ? erroTelefone(telefone) : '',
    email: email !== inicial.email ? erroEmail(email) : ''
  }
  const ROTULOS = {
    nome: 'Nome', documento: dados.tipo === 'empresa' ? 'CNPJ' : 'CPF', telefone: 'Telefone', email: 'E-mail'
  }
  const ORDEM = ['nome', 'documento', 'telefone', 'email'] as const
  const invalidos = ORDEM.filter((k) => erros[k])

  /** Só consulta quando o documento tem dígitos e mudou em relação ao salvo. */
  async function verificarDuplicado(): Promise<Cliente | null> {
    if (!soDigitos(documento)) return null
    if (cliente && soDigitos(cliente.documento ?? '') === soDigitos(documento)) return null
    try {
      return await window.api.buscarDuplicado(documento, cliente?.id)
    } catch {
      return null
    }
  }

  async function aoSair() {
    if (erros.documento) return
    const dup = await verificarDuplicado()
    setDuplicado(dup)
    setAvisado(dup ? soDigitos(documento) : '')
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setTentou(true)
    if (invalidos.length) {
      setAviso({ tipo: 'pendencias', texto: `Faltam ajustes: ${invalidos.map((k) => ROTULOS[k]).join(', ')}.` })
      document.getElementById(`ficha-${invalidos[0]}`)?.focus()
      return
    }
    setAviso(null)
    const digitos = soDigitos(documento)
    if (digitos && avisado !== digitos) {
      // o aviso aparece antes de salvar; o segundo clique segue em frente
      const dup = await verificarDuplicado()
      if (dup) {
        setDuplicado(dup)
        setAvisado(digitos)
        return
      }
    }
    const editando = cliente !== null
    try {
      if (!cliente) {
        const novo = await window.api.criarCliente(dados)
        aplicar(novo)
        setProximoPasso(true)
        setAviso({ tipo: 'sucesso', texto: `Cliente criado: ${novo.nome}` })
        aoSalvarNovo(novo.id)
      } else {
        aplicar(await window.api.atualizarCliente(cliente.id, dados))
        setAviso({ tipo: 'sucesso', texto: 'Alterações salvas' })
      }
      setDuplicado(null)
      setTentou(false)
    } catch (err) {
      setAviso({ tipo: 'erro', texto: limparErro(err, editando ? 'Não foi possível salvar as alterações.' : 'Não foi possível criar o cliente.') })
    }
  }

  async function moverParaLixeira() {
    if (!cliente) return
    setConfirmando(false)
    try {
      await window.api.moverParaLixeira(cliente.id)
      aoVoltar()
    } catch {
      setAviso({ tipo: 'erro', texto: 'Não foi possível mover para a Lixeira.' })
    }
  }

  if (carregando) return <p style={{ color: '#5B6672' }}>Carregando…</p>

  const secoes = cliente && (
    <>
      <ContratosCliente clienteId={cliente.id} focoContratoId={focoContratoId} />
      <DocumentosCliente clienteId={cliente.id} />
    </>
  )

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 820 }}>
      <div>
        <Botao variante="secundario" onClick={aoVoltar}>← Voltar para Clientes</Botao>
      </div>
      {aviso && (
        <div
          ref={avisoRef}
          tabIndex={-1}
          role={aviso.tipo === 'sucesso' ? 'status' : 'alert'}
          style={{ padding: '14px 18px', borderRadius: 12, fontSize: 16, fontWeight: 700, outline: 'none', ...ESTILO_AVISO[aviso.tipo] }}
        >
          {aviso.texto}
        </div>
      )}

      <h2 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: '#004182' }}>
        {cliente ? cliente.nome : 'Novo cliente'}
      </h2>
      {cliente && (
        <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.6 }}>
          {cliente.tipo === 'empresa' ? 'Empresa' : 'Pessoa'}
          {cliente.documento ? ` · ${exibirDocumento(cliente.documento)}` : ''}
          {cliente.telefone ? ` · ${exibirTelefone(cliente.telefone)}` : ''}
          {cliente.email ? ` · ${cliente.email}` : ''}
          {semContato(cliente.telefone, cliente.email) && <> · <SeloSemContato /></>}
        </p>
      )}

      {cliente && proximoPasso && (
        <section
          aria-labelledby="proximo-passo"
          style={{ border: '2px solid #A88E71', borderRadius: 14, padding: 20, display: 'flex', flexDirection: 'column', gap: 16, background: '#FBF8F3' }}
        >
          <h3 id="proximo-passo" style={{ margin: 0, fontSize: 18, color: '#004182' }}>Próximo passo: anexar PDFs e adicionar contrato</h3>
          <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.6 }}>
            Guarde o PDF da cotação e, se o seguro já foi fechado, cadastre o contrato. Dá para fazer depois.
          </p>
          {secoes}
        </section>
      )}

      <form onSubmit={salvar} style={cartao} noValidate>
        <h3 style={{ margin: 0, fontSize: 18 }}>Dados do cliente</h3>
        <label style={rotulo}>
          Tipo
          <select
            value={dados.tipo}
            onChange={(e) => {
              const tipo = e.target.value as TipoCliente
              mudar({ tipo, documento: mascaraDocumento(documento, tipo) })
              setDuplicado(null)
              setAvisado('')
            }}
            style={campo}
          >
            <option value="pessoa">Pessoa</option>
            <option value="empresa">Empresa</option>
          </select>
        </label>
        <CampoMascarado
          id="ficha-nome" rotulo="Nome" valor={dados.nome} aoMudar={(v) => mudar({ nome: v })}
          erro={erros.nome} mostrarErro={tentou}
        />
        <CampoMascarado
          id="ficha-documento" rotulo={ROTULOS.documento} valor={documento} inputMode="numeric"
          placeholder={dados.tipo === 'empresa' ? '00.000.000/0000-00' : '000.000.000-00'}
          mascara={(v) => mascaraDocumento(v, dados.tipo)}
          aoMudar={(v) => { mudar({ documento: v }); setDuplicado(null); setAvisado('') }}
          aoSair={() => void aoSair()}
          erro={erros.documento} mostrarErro={tentou}
        />
        {duplicado && (
          <p role="status" style={{ margin: 0, padding: '10px 14px', borderRadius: 10, background: '#FCEFD3', color: '#7A4B00', fontWeight: 600 }}>
            Já existe um cliente com este CPF/CNPJ: {duplicado.nome}
          </p>
        )}
        <CampoMascarado
          id="ficha-telefone" rotulo="Telefone" valor={telefone} inputMode="tel" placeholder="+55 (11) 91234-5678"
          mascara={mascaraTelefone} aoMudar={(v) => mudar({ telefone: v })}
          erro={erros.telefone} mostrarErro={tentou}
        />
        <CampoMascarado
          id="ficha-email" rotulo="E-mail" valor={email} inputMode="email" placeholder="nome@empresa.com.br"
          aoMudar={(v) => mudar({ email: v })} erro={erros.email} mostrarErro={tentou}
        />
        <label style={rotulo}>
          Observação
          <textarea
            value={dados.observacao}
            onChange={(e) => mudar({ observacao: e.target.value })}
            rows={3}
            style={{ ...campo, height: 'auto', padding: 14, resize: 'vertical' }}
          />
        </label>
        <p style={{ margin: 0, fontSize: 14, color: '#5B6672' }}>Só o nome é obrigatório. Sem telefone nem e-mail, o cliente fica marcado como "sem contato".</p>
        <div>
          <Botao type="submit">Salvar</Botao>
        </div>
      </form>

      {cliente && (
        <>
          {!proximoPasso && secoes}
          <div>
            <Botao variante="perigo" onClick={() => setConfirmando(true)}>Mover para a Lixeira</Botao>
          </div>
          <Confirmar
            aberto={confirmando}
            titulo="Mover para a Lixeira?"
            mensagem={`${cliente.nome} sai da lista de clientes e fica na Lixeira por 90 dias. Nesse prazo você pode restaurar. Depois disso é apagado de vez.`}
            rotuloConfirmar="Sim, mover para a Lixeira"
            aoConfirmar={() => void moverParaLixeira()}
            aoCancelar={() => setConfirmando(false)}
          />
        </>
      )}
    </section>
  )
}
