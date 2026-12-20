import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Configuracoes } from '@/renderer/telas/Configuracoes'
import { Inicio } from '@/renderer/telas/Inicio'
import type { Api, EstadoBackup, ItemBackup, ResultadoBackup } from '@/shared/api'

const estado = (o: Partial<EstadoBackup> = {}): EstadoBackup => ({
  ultimoLocal: '2026-12-20-1230', ultimoExterno: '2026-12-18-0905', pastaExterna: 'E:\\Backup Rassan', externoConectado: true,
  externoAtrasado: false, diasSemExterno: 2, diasSemLocal: 0, localAtrasado: false, ultimaFalha: null, ...o
})
const resultado = (o: Partial<ResultadoBackup> = {}): ResultadoBackup => ({
  local: true, externo: true, conferido: true, arquivo: 'rassan-2026-12-20-1500.db', pdfsCopiados: 3, falhasPdf: 0, avisos: [], externoMotivo: null, ...o
})
const itens: ItemBackup[] = [
  { id: 'local:2026-12-20-1230', carimbo: '2026-12-20-1230', origem: 'local' },
  { id: 'externo:2026-12-18-0905', carimbo: '2026-12-18-0905', origem: 'externo' }
]

function instalar(sobre: Record<string, unknown> = {}) {
  const a = {
    obterEstadoBackup: vi.fn().mockResolvedValue(estado()),
    fazerBackupAgora: vi.fn().mockResolvedValue(resultado()),
    escolherPastaExterna: vi.fn().mockResolvedValue({ ok: true, estado: estado({ pastaExterna: 'F:\\Novo' }) }),
    removerPastaExterna: vi.fn().mockResolvedValue(estado({ pastaExterna: null, ultimoExterno: null, externoConectado: false })),
    listarBackups: vi.fn().mockResolvedValue(itens),
    restaurarBackup: vi.fn().mockResolvedValue(undefined),
    contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

describe('Configuracoes', () => {
  it('mostra o último backup local e externo em dd/mm/aaaa HH:MM e a pasta externa', async () => {
    instalar()
    render(<Configuracoes />)
    expect(await screen.findByText('20/12/2026 12:30')).toBeInTheDocument()
    expect(screen.getByText('18/12/2026 09:05')).toBeInTheDocument()
    expect(screen.getByText('E:\\Backup Rassan')).toBeInTheDocument()
  })

  it('sem backups e sem disco: diz isso por escrito', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ ultimoLocal: null, ultimoExterno: null, pastaExterna: null, externoConectado: false })) })
    render(<Configuracoes />)
    expect(await screen.findByText('Nenhum disco externo configurado.')).toBeInTheDocument()
    expect(screen.getAllByText('Nenhum ainda')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Remover disco externo' })).not.toBeInTheDocument()
  })

  it('Fazer backup agora: mostra andamento e depois o resultado em português', async () => {
    let soltar!: (r: ResultadoBackup) => void
    const a = instalar({ fazerBackupAgora: vi.fn(() => new Promise<ResultadoBackup>((res) => { soltar = res })) })
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Fazer backup agora' }))
    const andando = screen.getByRole('button', { name: 'Fazendo backup…' })
    expect(andando).toBeDisabled()
    a.obterEstadoBackup.mockResolvedValue(estado({ ultimoLocal: '2026-12-20-1500' }))
    soltar(resultado({ externo: false, externoMotivo: 'desconectado', falhasPdf: 2, avisos: ['2 PDFs não puderam ser copiados.'] }))
    const st = await screen.findByRole('status')
    expect(st).toHaveTextContent('Neste computador: feito e conferido.')
    expect(st).toHaveTextContent('Disco externo: não encontrado. Conecte o disco e faça o backup de novo.')
    expect(st).toHaveTextContent('2 PDFs não puderam ser copiados.')
    expect(await screen.findByText('20/12/2026 15:00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fazer backup agora' })).toBeEnabled()
  })

  it('backup local falhou: avisa com clareza', async () => {
    instalar({ fazerBackupAgora: vi.fn().mockResolvedValue(resultado({ local: false, conferido: false, externo: false })) })
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Fazer backup agora' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Neste computador: falhou. As cópias anteriores continuam guardadas.')
  })

  it('erro ao fazer backup aparece como alerta', async () => {
    instalar({ fazerBackupAgora: vi.fn().mockRejectedValue(new Error('Entre no programa para fazer o backup.')) })
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Fazer backup agora' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Entre no programa para fazer o backup.')
  })

  it('escolher e remover disco externo', async () => {
    const a = instalar()
    render(<Configuracoes />)
    await screen.findByText('E:\\Backup Rassan')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Escolher disco externo' }))
    expect(await screen.findByText('F:\\Novo')).toBeInTheDocument()
    a.escolherPastaExterna.mockResolvedValue({ ok: false, motivo: 'pasta_invalida' })
    await u.click(screen.getByRole('button', { name: 'Escolher disco externo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Essa pasta não pode ser usada')
    await u.click(screen.getByRole('button', { name: 'Remover disco externo' }))
    expect(await screen.findByText('Nenhum disco externo configurado.')).toBeInTheDocument()
    expect(a.removerPastaExterna).toHaveBeenCalled()
  })

  it('restaurar: escolhe um backup, confirma e chama restaurarBackup com o id (nunca caminho)', async () => {
    const a = instalar()
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Restaurar de um backup' }))
    const lista = await screen.findByRole('radiogroup', { name: 'Backups disponíveis' })
    await u.click(within(lista).getByRole('radio', { name: /18\/12\/2026 09:05.*disco externo/i }))
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    const caixa = screen.getByRole('alertdialog')
    expect(caixa).toHaveTextContent('18/12/2026 09:05')
    expect(caixa).toHaveTextContent('guardado antes')
    expect(caixa).toHaveTextContent('fechar e abrir de novo')
    await u.click(within(caixa).getByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(a.restaurarBackup).toHaveBeenCalledWith('externo:2026-12-18-0905'))
  })

  it('cancelar a confirmação não restaura; erro na restauração aparece', async () => {
    const a = instalar({ restaurarBackup: vi.fn().mockRejectedValue(new Error('Este backup não abre com a sua chave ou está danificado. Nada foi alterado.')) })
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Restaurar de um backup' }))
    await u.click(await screen.findByRole('radio', { name: /20\/12\/2026 12:30/ }))
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(a.restaurarBackup).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nada foi alterado.')
  })

  it('sem backups disponíveis: diz isso', async () => {
    instalar({ listarBackups: vi.fn().mockResolvedValue([]) })
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Restaurar de um backup' }))
    expect(await screen.findByText('Nenhum backup encontrado.')).toBeInTheDocument()
  })

  it('lembra da Lixeira e abre a Lixeira', async () => {
    instalar()
    const lixeira = vi.fn()
    render(<Configuracoes aoAbrirLixeira={lixeira} />)
    expect(screen.getByText('Apagou um cliente sem querer? Use a Lixeira.')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Abrir a Lixeira' }))
    expect(lixeira).toHaveBeenCalled()
  })

  it('botões com pelo menos 44 px', async () => {
    instalar()
    render(<Configuracoes aoAbrirLixeira={vi.fn()} />)
    await screen.findByText('20/12/2026 12:30')
    for (const b of screen.getAllByRole('button')) expect(parseInt(b.style.minHeight)).toBeGreaterThanOrEqual(44)
  })
})

describe('Início: aviso do disco externo', () => {
  const props = { aoAbrirRenovacoes: vi.fn(), aoAbrirCotacoes: vi.fn() }

  it('mais de 7 dias sem cópia: aviso com o número de dias', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ externoAtrasado: true, diasSemExterno: 9 })) })
    render(<Inicio {...props} />)
    expect(await screen.findByText(/O disco externo está há 9 dias sem cópia\./)).toBeInTheDocument()
  })

  it('configurado e nunca copiado', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ ultimoExterno: null, externoAtrasado: true, diasSemExterno: null })) })
    render(<Inicio {...props} />)
    expect(await screen.findByText(/O disco externo ainda não recebeu nenhuma cópia\./)).toBeInTheDocument()
  })

  it('sem disco configurado: linha mais suave', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ pastaExterna: null, ultimoExterno: null, externoConectado: false })) })
    render(<Inicio {...props} />)
    expect(await screen.findByText(/Nenhum disco externo configurado\./)).toBeInTheDocument()
  })

  it('em dia (7 dias ou menos): nenhum aviso', async () => {
    const a = instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ diasSemExterno: 7 })) })
    render(<Inicio {...props} />)
    await waitFor(() => expect(a.obterEstadoBackup).toHaveBeenCalled())
    await screen.findByText('Vencem em até 30 dias')
    expect(screen.queryByText(/disco externo/i)).not.toBeInTheDocument()
  })

  it('aviso tem botão para Configurações quando a tela recebe o atalho', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ externoAtrasado: true, diasSemExterno: 9 })) })
    const ir = vi.fn()
    render(<Inicio {...props} aoAbrirConfiguracoes={ir} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Fazer backup em Configurações' }))
    expect(ir).toHaveBeenCalled()
  })
})

describe('rodada de correções 1: Configurações', () => {
  const prefixo = (m: string) => new Error(`Error invoking remote method 'api:x': Error: ${m}`)

  it('erros do Electron aparecem sem o prefixo em inglês (backup e restauração)', async () => {
    instalar({
      fazerBackupAgora: vi.fn().mockRejectedValue(prefixo('Mensagem em português')),
      restaurarBackup: vi.fn().mockRejectedValue(prefixo('Restauração recusada.'))
    })
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Fazer backup agora' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Mensagem em português$/)
    await u.click(screen.getByRole('button', { name: 'Restaurar de um backup' }))
    await u.click(await screen.findByRole('radio', { name: /20\/12\/2026 12:30/ }))
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/^Restauração recusada\.$/))
  })

  it('diferencia disco não configurado de cópia externa que falhou', async () => {
    const a = instalar({ fazerBackupAgora: vi.fn().mockResolvedValue(resultado({ externo: false, externoMotivo: 'falhou' })) })
    render(<Configuracoes />)
    await screen.findByText('20/12/2026 12:30')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Fazer backup agora' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Disco externo: a cópia falhou. As cópias anteriores no disco continuam guardadas.')
    a.fazerBackupAgora.mockResolvedValue(resultado({ externo: false, externoMotivo: 'sem_disco' }))
    await u.click(screen.getByRole('button', { name: 'Fazer backup agora' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Disco externo: nenhum configurado.'))
  })

  it('mostra a última falha do backup automático', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ ultimaFalha: { mensagem: 'Disco cheio.', quando: '2026-12-20T12:30' } })) })
    render(<Configuracoes />)
    expect(await screen.findByText(/O último backup automático falhou \(20\/12\/2026 12:30\): Disco cheio\./)).toBeInTheDocument()
  })
})

describe('rodada de correções 1: Início', () => {
  const props = { aoAbrirRenovacoes: vi.fn(), aoAbrirCotacoes: vi.fn() }

  it('backup local com mais de 2 dias: linha com o número de dias e botão', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ ultimoLocal: '2026-12-16-1230', diasSemLocal: 4, localAtrasado: true })) })
    const ir = vi.fn()
    render(<Inicio {...props} aoAbrirConfiguracoes={ir} />)
    expect(await screen.findByText(/O último backup neste computador foi há 4 dias\./)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Fazer backup em Configurações' }))
    expect(ir).toHaveBeenCalled()
  })

  it('nenhum backup local ainda não gera aviso de atraso', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ ultimoLocal: null, diasSemLocal: null, localAtrasado: false })) })
    render(<Inicio {...props} />)
    await screen.findByText('Vencem em até 30 dias')
    expect(screen.queryByText(/backup neste computador/)).not.toBeInTheDocument()
  })

  it('falha do backup automático aparece no Início', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ ultimaFalha: { mensagem: 'Disco cheio.', quando: '2026-12-20T12:30' } })) })
    render(<Inicio {...props} />)
    expect(await screen.findByText(/O último backup automático falhou: Disco cheio\./)).toBeInTheDocument()
  })

  it('sem disco configurado: botão "Escolher disco externo" leva a Configurações', async () => {
    instalar({ obterEstadoBackup: vi.fn().mockResolvedValue(estado({ pastaExterna: null, ultimoExterno: null, externoConectado: false })) })
    const ir = vi.fn()
    render(<Inicio {...props} aoAbrirConfiguracoes={ir} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Escolher disco externo' }))
    expect(ir).toHaveBeenCalled()
  })
})
