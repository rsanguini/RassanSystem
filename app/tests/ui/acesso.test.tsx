import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/renderer/App'
import { Menu } from '@/renderer/componentes/Menu'
import type { Api } from '@/shared/api'

function api(sobre: Partial<Api> = {}): Api {
  return {
    estadoInicial: vi.fn().mockResolvedValue('bloqueado'),
    criarAcesso: vi.fn().mockResolvedValue({ codigoRecuperacao: 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2' }),
    entrar: vi.fn().mockResolvedValue({ ok: true }),
    entrarComCodigo: vi.fn().mockResolvedValue({ ok: true }),
    trocarSenha: vi.fn().mockResolvedValue({ ok: true }),
    // o Shell abre no Início, que consulta os cartões
    contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
    ...sobre
  } as Api
}

function instalar(sobre?: Partial<Api>) {
  const a = api(sobre)
  window.api = a
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

describe('primeiro acesso', () => {
  it('exige 8+ caracteres e confirmação igual', async () => {
    const u = userEvent.setup()
    const a = instalar({ estadoInicial: vi.fn().mockResolvedValue('primeiro_acesso') })
    render(<App />)
    await screen.findByRole('heading', { name: 'Primeiro acesso' })

    await u.type(screen.getByLabelText('Senha'), '1234567')
    await u.type(screen.getByLabelText('Repita a senha'), '1234567')
    await u.click(screen.getByRole('button', { name: 'Criar senha e entrar' }))
    expect(await screen.findByText('A senha precisa ter pelo menos 8 caracteres.')).toBeInTheDocument()

    await u.type(screen.getByLabelText('Senha'), '8')
    await u.click(screen.getByRole('button', { name: 'Criar senha e entrar' }))
    expect(await screen.findByText('As senhas não são iguais.')).toBeInTheDocument()
    expect(a.criarAcesso).not.toHaveBeenCalled()
  })

  it('mostra o código e só avança depois de marcar a caixa', async () => {
    const u = userEvent.setup()
    const a = instalar({ estadoInicial: vi.fn().mockResolvedValue('primeiro_acesso') })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.type(screen.getByLabelText('Repita a senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Criar senha e entrar' }))

    expect(await screen.findByText('ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2')).toBeInTheDocument()
    expect(a.criarAcesso).toHaveBeenCalledWith('senha-12345')
    const continuar = screen.getByRole('button', { name: 'Continuar' })
    expect(continuar).toBeDisabled()
    await u.click(screen.getByLabelText('Imprimi ou guardei o código'))
    expect(continuar).toBeEnabled()
    await u.click(continuar)
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
  })
})

describe('login', () => {
  it('senha incorreta', async () => {
    const u = userEvent.setup()
    instalar({ entrar: vi.fn().mockResolvedValue({ ok: false, motivo: 'senha_incorreta' }) })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'qualquer-coisa')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Senha incorreta.')).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('banco ilegível: mensagem exata e nada é apagado (só entrar foi chamado)', async () => {
    const u = userEvent.setup()
    const a = instalar({ entrar: vi.fn().mockResolvedValue({ ok: false, motivo: 'banco_ilegivel' }) })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(
      await screen.findByText('Não foi possível abrir os dados. Use "Restaurar de um backup" nesta tela.')
    ).toBeInTheDocument()
    expect(a.criarAcesso).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
  })

  it('chaves corrompidas', async () => {
    const u = userEvent.setup()
    instalar({ entrar: vi.fn().mockResolvedValue({ ok: false, motivo: 'chaves_invalidas' }) })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(
      await screen.findByText(
        'O arquivo de chaves está corrompido. Use "Restaurar de um backup" nesta tela.'
      )
    ).toBeInTheDocument()
  })

  it('chaves faltando: mensagem própria apontando para a restauração, com o botão na tela', async () => {
    const u = userEvent.setup()
    instalar({ entrar: vi.fn().mockResolvedValue({ ok: false, motivo: 'chaves_ausentes' }) })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(
      await screen.findByText(
        'O arquivo de chaves (chaves.json) está faltando. Use "Restaurar de um backup" nesta tela: cada backup guarda uma cópia dele.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restaurar de um backup' })).toBeInTheDocument()
  })

  it('entra com sucesso e mostra o menu', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(screen.getByRole('navigation')).toBeInTheDocument())
    expect(a.entrar).toHaveBeenCalledWith('senha-12345')
  })

  it('esqueci a senha: código + nova senha', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<App />)
    await u.click(await screen.findByRole('button', { name: 'Esqueci a senha' }))
    await u.type(screen.getByLabelText('Código de recuperação'), 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2')
    await u.type(screen.getByLabelText('Nova senha'), 'curta')
    await u.type(screen.getByLabelText('Repita a nova senha'), 'curta')
    await u.click(screen.getByRole('button', { name: 'Definir nova senha e entrar' }))
    expect(await screen.findByText('A senha precisa ter pelo menos 8 caracteres.')).toBeInTheDocument()
    expect(a.entrarComCodigo).not.toHaveBeenCalled()

    await u.clear(screen.getByLabelText('Nova senha'))
    await u.clear(screen.getByLabelText('Repita a nova senha'))
    await u.type(screen.getByLabelText('Nova senha'), 'nova-senha-123')
    await u.type(screen.getByLabelText('Repita a nova senha'), 'nova-senha-123')
    await u.click(screen.getByRole('button', { name: 'Definir nova senha e entrar' }))
    await screen.findByRole('navigation')
    expect(a.entrarComCodigo).toHaveBeenCalledWith('ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2', 'nova-senha-123')
  })

  it('código incorreto', async () => {
    const u = userEvent.setup()
    instalar({ entrarComCodigo: vi.fn().mockResolvedValue({ ok: false, motivo: 'codigo_incorreto' }) })
    render(<App />)
    await u.click(await screen.findByRole('button', { name: 'Esqueci a senha' }))
    await u.type(screen.getByLabelText('Código de recuperação'), 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA')
    await u.type(screen.getByLabelText('Nova senha'), 'nova-senha-123')
    await u.type(screen.getByLabelText('Repita a nova senha'), 'nova-senha-123')
    await u.click(screen.getByRole('button', { name: 'Definir nova senha e entrar' }))
    expect(await screen.findByText('Código de recuperação incorreto.')).toBeInTheDocument()
  })
})

describe('menu', () => {
  it('itens na ordem do protótipo, com o ativo marcado', async () => {
    const u = userEvent.setup()
    const aoSelecionar = vi.fn()
    render(<Menu atual="clientes" aoSelecionar={aoSelecionar} />)
    const nomes = screen.getAllByRole('button').map((b) => b.textContent)
    expect(nomes).toEqual([
      'Novo orçamento', 'Início', 'Planos de saúde', 'Clientes', 'Cotações', 'Renovações', 'Sinistros', 'Cancelamentos', 'Relatórios', 'Lixeira', 'Configurações'
    ])
    expect(screen.getByRole('button', { name: 'Clientes' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Início' })).not.toHaveAttribute('aria-current')
    await u.click(screen.getByRole('button', { name: 'Lixeira' }))
    expect(aoSelecionar).toHaveBeenCalledWith('lixeira')
    await u.click(screen.getByRole('button', { name: 'Novo orçamento' }))
    expect(aoSelecionar).toHaveBeenCalledWith('novo')
  })

  it('Configurações abre a tela de backup (não há mais telas "Em construção")', async () => {
    const u = userEvent.setup()
    instalar({
      obterEstadoBackup: vi.fn().mockResolvedValue({
        ultimoLocal: null, ultimoExterno: null, pastaExterna: null, externoConectado: false, externoAtrasado: false, diasSemExterno: null
      })
    })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('navigation')
    await u.click(screen.getByRole('button', { name: 'Configurações' }))
    expect(screen.getByRole('heading', { name: 'Configurações' })).toBeInTheDocument()
    expect(screen.queryByText('Em construção')).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Fazer backup agora' })).toBeInTheDocument()
    expect(screen.getByText('Apagou um cliente sem querer? Use a Lixeira.')).toBeInTheDocument()
  })

  it('Sinistros e Cancelamentos têm tela própria no menu', async () => {
    const u = userEvent.setup()
    instalar({
      listarSinistros: vi.fn().mockResolvedValue([]),
      listarCancelados: vi.fn().mockResolvedValue([])
    })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('navigation')
    await u.click(screen.getByRole('button', { name: 'Sinistros' }))
    expect(screen.getByRole('heading', { name: 'Sinistros' })).toBeInTheDocument()
    expect(await screen.findByText('Nenhum sinistro registrado ainda.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Cancelamentos' }))
    expect(screen.getByRole('heading', { name: 'Cancelamentos' })).toBeInTheDocument()
    expect(await screen.findByText(/Nenhum cancelamento/)).toBeInTheDocument()
    expect(screen.queryByText('Em construção')).not.toBeInTheDocument()
  })
})
