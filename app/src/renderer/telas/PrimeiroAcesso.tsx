import { useState, type FormEvent } from 'react'
import { SENHA_MINIMA } from '@/shared/api'
import { Botao } from '../componentes/Botao'
import { RestaurarSemBanco } from './RestaurarSemBanco'
import {
  EstruturaAcesso,
  estiloCampo,
  estiloErro,
  estiloRotulo,
  estiloTexto,
  estiloTitulo
} from './EstruturaAcesso'

export function PrimeiroAcesso({ aoConcluir }: { aoConcluir: () => void }) {
  const [senha, setSenha] = useState('')
  const [repita, setRepita] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [codigo, setCodigo] = useState<string | null>(null)
  const [guardado, setGuardado] = useState(false)
  const [restaurando, setRestaurando] = useState(false)

  async function criar(e: FormEvent) {
    e.preventDefault()
    if (senha.length < SENHA_MINIMA) return setErro(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`)
    if (senha !== repita) return setErro('As senhas não são iguais.')
    setErro('')
    setEnviando(true)
    try {
      const r = await window.api.criarAcesso(senha)
      setCodigo(r.codigoRecuperacao)
    } catch {
      setErro('Não foi possível criar o acesso. Nada foi salvo; tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  if (restaurando) return <RestaurarSemBanco computadorNovo aoVoltar={() => { setRestaurando(false); setErro('') }} />

  if (codigo) {
    return (
      <EstruturaAcesso>
        <h2 style={estiloTitulo}>Código de recuperação</h2>
        <p style={estiloTexto}>
          Imprima e guarde em local seguro. É a única forma de entrar se a senha for esquecida, e não será mostrado de novo.
        </p>
        <div
          data-testid="codigo-recuperacao"
          style={{
            background: '#F5EEE4',
            border: '1px solid #A88E71',
            borderRadius: 10,
            padding: '18px 16px',
            textAlign: 'center',
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: '0.06em',
            fontFamily: 'ui-monospace, Consolas, monospace',
            userSelect: 'all'
          }}
        >
          {codigo}
        </div>
        <Botao variante="secundario" onClick={() => window.print()}>
          Imprimir
        </Botao>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 16, fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={guardado}
            onChange={(e) => setGuardado(e.target.checked)}
            style={{ width: 22, height: 22 }}
          />
          Imprimi ou guardei o código
        </label>
        <Botao disabled={!guardado} onClick={aoConcluir} style={{ height: 50 }}>
          Continuar
        </Botao>
      </EstruturaAcesso>
    )
  }

  return (
    <EstruturaAcesso>
      <h2 style={estiloTitulo}>Primeiro acesso</h2>
      <p style={estiloTexto}>
        Crie a senha que vai abrir o sistema neste computador. Ela é pedida toda vez que o programa abrir.
      </p>
      <form onSubmit={criar} style={{ display: 'flex', flexDirection: 'column', gap: 20 }} noValidate>
        <label style={estiloRotulo}>
          Senha
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus style={estiloCampo} />
        </label>
        <label style={estiloRotulo}>
          Repita a senha
          <input type="password" value={repita} onChange={(e) => setRepita(e.target.value)} style={estiloCampo} />
        </label>
        <div
          style={{
            background: '#F5EEE4',
            border: '1px solid #A88E71',
            borderRadius: 10,
            padding: '14px 16px',
            fontSize: 14,
            lineHeight: 1.5
          }}
        >
          Depois de criar a senha, o sistema mostra um <strong>código de recuperação</strong>. Imprima e guarde em local
          seguro: ele é a única forma de entrar se a senha for esquecida.
        </div>
        {erro && <p role="alert" style={estiloErro}>{erro}</p>}
        <Botao type="submit" disabled={enviando} style={{ height: 50 }}>
          Criar senha e entrar
        </Botao>
      </form>
      <p style={estiloTexto}>
        Já usava o sistema em outro computador? Não crie uma senha nova: restaure o backup.
      </p>
      <Botao variante="secundario" onClick={() => setRestaurando(true)} disabled={enviando}>
        Já tenho backup (computador novo)
      </Botao>
    </EstruturaAcesso>
  )
}
