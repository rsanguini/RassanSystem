import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import type { Cliente, NovoCliente, TipoCliente } from '@/shared/tipos'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'

const campo: CSSProperties = { height: 48, border: '1px solid #CFC7BB', borderRadius: 10, padding: '0 14px', fontSize: 16, fontFamily: 'inherit', color: '#1B2733', background: '#fff', width: '100%' }
const rotulo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 600, color: '#1B2733' }
const cartao: CSSProperties = { background: '#fff', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }
const soDigitos = (s: string) => s.replace(/\D/g, '')

const VAZIO: NovoCliente = { tipo: 'pessoa', nome: '', documento: '', telefone: '', email: '', observacao: '' }

export interface FichaProps {
  /** null = cadastro de cliente novo */
  id: number | null
  aoVoltar: () => void
  aoSalvarNovo: (id: number) => void
}

export function Ficha({ id, aoVoltar, aoSalvarNovo }: FichaProps) {
  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [dados, setDados] = useState<NovoCliente>(VAZIO)
  const [carregando, setCarregando] = useState(id !== null)
  const [erro, setErro] = useState('')
  const [salvo, setSalvo] = useState(false)
  const [duplicado, setDuplicado] = useState<Cliente | null>(null)
  /** dígitos do documento para os quais o aviso de duplicado já foi mostrado */
  const [avisado, setAvisado] = useState('')
  const [confirmando, setConfirmando] = useState(false)

  function aplicar(c: Cliente) {
    setCliente(c)
    setDados({
      tipo: c.tipo, nome: c.nome, documento: c.documento ?? '', telefone: c.telefone ?? '',
      email: c.email ?? '', observacao: c.observacao ?? ''
    })
  }

  useEffect(() => {
    if (id === null) return
    let ativo = true
    window.api
      .obterCliente(id)
      .then((c) => {
        if (!ativo) return
        if (c) aplicar(c)
        else setErro('Cliente não encontrado.')
        setCarregando(false)
      })
      .catch(() => {
        if (!ativo) return
        setErro('Não foi possível abrir o cliente.')
        setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [id])

  const mudar = (parcial: Partial<NovoCliente>) => {
    setDados((d) => ({ ...d, ...parcial }))
    setSalvo(false)
  }

  /** Só consulta quando o documento tem dígitos e mudou em relação ao salvo. */
  async function verificarDuplicado(): Promise<Cliente | null> {
    const doc = dados.documento ?? ''
    if (!soDigitos(doc)) return null
    if (cliente && soDigitos(cliente.documento ?? '') === soDigitos(doc)) return null
    try {
      return await window.api.buscarDuplicado(doc, id ?? undefined)
    } catch {
      return null
    }
  }

  async function aoSair() {
    const dup = await verificarDuplicado()
    setDuplicado(dup)
    setAvisado(dup ? soDigitos(dados.documento ?? '') : '')
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (!dados.nome.trim()) return setErro('Informe o nome.')
    if (!dados.telefone?.trim() && !dados.email?.trim()) return setErro('Informe um telefone ou e-mail.')
    const digitos = soDigitos(dados.documento ?? '')
    if (digitos && avisado !== digitos) {
      // o aviso aparece antes de salvar; o segundo clique segue em frente
      const dup = await verificarDuplicado()
      if (dup) {
        setDuplicado(dup)
        setAvisado(digitos)
        return
      }
    }
    try {
      if (id === null) {
        const novo = await window.api.criarCliente(dados)
        aoSalvarNovo(novo.id)
      } else {
        aplicar(await window.api.atualizarCliente(id, dados))
        setDuplicado(null)
        setSalvo(true)
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') : 'Não foi possível salvar.')
    }
  }

  async function moverParaLixeira() {
    if (id === null) return
    setConfirmando(false)
    try {
      await window.api.moverParaLixeira(id)
      aoVoltar()
    } catch {
      setErro('Não foi possível mover para a Lixeira.')
    }
  }

  if (carregando) return <p style={{ color: '#5B6672' }}>Carregando…</p>

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 820 }}>
      <div>
        <Botao variante="secundario" onClick={aoVoltar}>← Voltar para Clientes</Botao>
      </div>
      <h2 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: '#004182' }}>
        {cliente ? cliente.nome : 'Novo cliente'}
      </h2>
      {cliente && (
        <p style={{ margin: 0, color: '#5B6672', lineHeight: 1.6 }}>
          {cliente.tipo === 'empresa' ? 'Empresa' : 'Pessoa'}
          {cliente.documento ? ` · ${cliente.documento}` : ''}
          {cliente.telefone ? ` · ${cliente.telefone}` : ''}
          {cliente.email ? ` · ${cliente.email}` : ''}
        </p>
      )}

      <form onSubmit={salvar} style={cartao} noValidate>
        <h3 style={{ margin: 0, fontSize: 18 }}>Dados do cliente</h3>
        <label style={rotulo}>
          Tipo
          <select
            value={dados.tipo}
            onChange={(e) => mudar({ tipo: e.target.value as TipoCliente })}
            style={campo}
          >
            <option value="pessoa">Pessoa</option>
            <option value="empresa">Empresa</option>
          </select>
        </label>
        <label style={rotulo}>
          Nome
          <input value={dados.nome} onChange={(e) => mudar({ nome: e.target.value })} style={campo} />
        </label>
        <label style={rotulo}>
          CPF/CNPJ
          <input
            value={dados.documento}
            onChange={(e) => {
              mudar({ documento: e.target.value })
              setDuplicado(null)
              setAvisado('')
            }}
            onBlur={() => void aoSair()}
            style={campo}
          />
        </label>
        {duplicado && (
          <p role="status" style={{ margin: 0, padding: '10px 14px', borderRadius: 10, background: '#FCEFD3', color: '#7A4B00', fontWeight: 600 }}>
            Já existe um cliente com este CPF/CNPJ: {duplicado.nome}
          </p>
        )}
        <label style={rotulo}>
          Telefone
          <input value={dados.telefone} onChange={(e) => mudar({ telefone: e.target.value })} style={campo} />
        </label>
        <label style={rotulo}>
          E-mail
          <input value={dados.email} onChange={(e) => mudar({ email: e.target.value })} style={campo} />
        </label>
        <label style={rotulo}>
          Observação
          <textarea
            value={dados.observacao}
            onChange={(e) => mudar({ observacao: e.target.value })}
            rows={3}
            style={{ ...campo, height: 'auto', padding: 14, resize: 'vertical' }}
          />
        </label>
        <p style={{ margin: 0, fontSize: 14, color: '#5B6672' }}>Só o nome e um contato (telefone ou e-mail) são obrigatórios.</p>
        {erro && <p role="alert" style={{ margin: 0, color: '#A4261C', fontSize: 15, fontWeight: 600 }}>{erro}</p>}
        {salvo && <p role="status" style={{ margin: 0, color: '#1E6B3A', fontWeight: 600 }}>Dados salvos.</p>}
        <div>
          <Botao type="submit">Salvar</Botao>
        </div>
      </form>

      {cliente && (
        <>
          <div style={cartao}>
            <h3 style={{ margin: 0, fontSize: 18 }}>Contratos</h3>
            <p style={{ margin: 0, color: '#5B6672' }}>Contratos: em construção (Tarefa 7).</p>
          </div>
          <div style={cartao}>
            <h3 style={{ margin: 0, fontSize: 18 }}>Documentos</h3>
            <p style={{ margin: 0, color: '#5B6672' }}>PDFs: em construção (Tarefa 8).</p>
          </div>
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
