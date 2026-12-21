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

const MENSAGENS: Record<string, string> = {
  senha_incorreta: 'Senha incorreta.',
  banco_ilegivel: 'Não foi possível abrir os dados. Use "Restaurar de um backup" nesta tela.',
  chaves_invalidas: 'O arquivo de chaves está corrompido. Use "Restaurar de um backup" nesta tela.',
  chaves_ausentes:
    'O arquivo de chaves (chaves.json) está faltando. Use "Restaurar de um backup" nesta tela: cada backup guarda uma cópia dele.',
  atualizacao_falhou:
    'Esta versão do programa precisa atualizar os dados, mas não conseguiu fazer a cópia de segurança antes (C:\\Rassan\\Backups). ' +
    'Nada foi alterado. Confira o espaço no disco e tente entrar de novo.',
  codigo_incorreto: 'Código de recuperação incorreto.',
  senha_curta: `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`
}

export function Login({ aoEntrar }: { aoEntrar: () => void }) {
  const [recuperando, setRecuperando] = useState(false)
  const [restaurando, setRestaurando] = useState(false)
  const [senha, setSenha] = useState('')
  const [codigo, setCodigo] = useState('')
  const [nova, setNova] = useState('')
  const [repita, setRepita] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function executar(chamada: () => Promise<{ ok: true } | { ok: false; motivo: string }>) {
    setErro('')
    setEnviando(true)
    try {
      const r = await chamada()
      if (r.ok) aoEntrar()
      else setErro(MENSAGENS[r.motivo] ?? 'Não foi possível entrar.')
    } catch {
      setErro('Não foi possível entrar. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  function entrar(e: FormEvent) {
    e.preventDefault()
    void executar(() => window.api.entrar(senha))
  }

  function recuperar(e: FormEvent) {
    e.preventDefault()
    if (nova.length < SENHA_MINIMA) return setErro(MENSAGENS.senha_curta)
    if (nova !== repita) return setErro('As senhas não são iguais.')
    void executar(() => window.api.entrarComCodigo(codigo, nova))
  }

  function alternar(valor: boolean) {
    setRecuperando(valor)
    setErro('')
  }

  if (restaurando) return <RestaurarSemBanco aoVoltar={() => { setRestaurando(false); setErro('') }} />

  if (recuperando) {
    return (
      <EstruturaAcesso>
        <h2 style={estiloTitulo}>Esqueci a senha</h2>
        <p style={estiloTexto}>Digite o código de recuperação impresso no primeiro acesso e escolha uma nova senha.</p>
        <form onSubmit={recuperar} style={{ display: 'flex', flexDirection: 'column', gap: 18 }} noValidate>
          <label style={estiloRotulo}>
            Código de recuperação
            <input value={codigo} onChange={(e) => setCodigo(e.target.value)} autoFocus autoComplete="off" style={estiloCampo} />
          </label>
          <label style={estiloRotulo}>
            Nova senha
            <input type="password" value={nova} onChange={(e) => setNova(e.target.value)} style={estiloCampo} />
          </label>
          <label style={estiloRotulo}>
            Repita a nova senha
            <input type="password" value={repita} onChange={(e) => setRepita(e.target.value)} style={estiloCampo} />
          </label>
          {erro && <p role="alert" style={estiloErro}>{erro}</p>}
          <Botao type="submit" disabled={enviando} style={{ height: 50 }}>
            Definir nova senha e entrar
          </Botao>
          <Botao variante="secundario" onClick={() => alternar(false)}>
            Voltar
          </Botao>
        </form>
      </EstruturaAcesso>
    )
  }

  return (
    <EstruturaAcesso>
      <h2 style={estiloTitulo}>Entrar</h2>
      <p style={estiloTexto}>Digite a senha para abrir o sistema.</p>
      <form onSubmit={entrar} style={{ display: 'flex', flexDirection: 'column', gap: 18 }} noValidate>
        <label style={estiloRotulo}>
          Senha
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus style={estiloCampo} />
        </label>
        {erro && <p role="alert" style={estiloErro}>{erro}</p>}
        <Botao type="submit" disabled={enviando} style={{ height: 50 }}>
          Entrar
        </Botao>
        <Botao variante="secundario" onClick={() => alternar(true)}>
          Esqueci a senha
        </Botao>
        <Botao variante="secundario" onClick={() => setRestaurando(true)}>
          Restaurar de um backup
        </Botao>
      </form>
    </EstruturaAcesso>
  )
}
