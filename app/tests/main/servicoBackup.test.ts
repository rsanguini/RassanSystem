// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { criarServicoAcesso, type ServicoAcesso } from '@/main/acesso'
import { lerConfigBackup } from '@/main/backup'
import { criarCliente } from '@/main/repos/clientes'
import { criarServicoBackup } from '@/main/servicoBackup'

let raiz: string
let dados: string
let clientes: string
let backups: string
let externa: string
let acesso: ServicoAcesso
let agora = '2026-12-20T12:30'

beforeAll(() => {
  // nada: cada teste cria o seu acesso (scrypt é lento, mas poucos testes)
})
beforeEach(async () => {
  raiz = mkdtempSync(join(tmpdir(), 'rassan-sbkp-'))
  dados = join(raiz, 'Dados')
  clientes = join(raiz, 'Clientes')
  backups = join(raiz, 'Backups')
  externa = join(raiz, 'Externo')
  mkdirSync(externa)
  acesso = criarServicoAcesso(dados)
  await acesso.criarAcesso('senha-bem-forte')
  criarCliente(acesso.obterDb(), { tipo: 'pessoa', nome: 'Ana', telefone: '1' }, '2026-12-20')
  agora = '2026-12-20T12:30'
})
afterEach(() => {
  acesso.fechar()
  rmSync(raiz, { recursive: true, force: true })
})

const servico = () =>
  criarServicoBackup({ acesso, raizDados: dados, raizClientes: clientes, pastaBackups: backups, agora: () => agora })

describe('criarServicoBackup', () => {
  it('backup agora, estado derivado dos arquivos e última cópia externa guardada na config', async () => {
    const s = servico()
    expect(s.definirPastaExterna(externa)).toBe(true)
    const r = await s.fazerAgora()
    expect(r).toMatchObject({ local: true, externo: true, conferido: true })
    expect(lerConfigBackup(dados)).toEqual({ pastaExterna: externa, ultimoExterno: '2026-12-20-1230' })
    expect(s.estado()).toMatchObject({ ultimoLocal: '2026-12-20-1230', ultimoExterno: '2026-12-20-1230', externoAtrasado: false })
    rmSync(externa, { recursive: true }) // disco desconectado
    agora = '2026-12-29T09:00'
    expect(s.estado()).toMatchObject({ externoConectado: false, ultimoExterno: '2026-12-20-1230', diasSemExterno: 9, externoAtrasado: true })
  })

  it('recusa pasta externa dentro das pastas do programa; remover limpa só a pasta', () => {
    const s = servico()
    expect(s.definirPastaExterna(clientes)).toBe(false)
    expect(s.definirPastaExterna(join(backups, 'x'))).toBe(false)
    expect(s.definirPastaExterna(join(raiz, 'nao-existe'))).toBe(false)
    expect(s.definirPastaExterna(externa)).toBe(true)
    expect(s.removerPastaExterna()).toMatchObject({ pastaExterna: null })
    expect(lerConfigBackup(dados).pastaExterna).toBeUndefined()
  })

  it('banco fechado: backup agora recusa com mensagem clara', async () => {
    acesso.fechar()
    await expect(servico().fazerAgora()).rejects.toThrow('Entre no programa para fazer o backup.')
  })

  it('restaurar com id inválido não fecha o banco', async () => {
    const s = servico()
    await expect(s.restaurar('local:../../Dados/rassan')).rejects.toThrow('Backup inválido.')
    await expect(s.restaurar('local:2026-01-01-1230')).rejects.toThrow('Este backup não foi encontrado.')
    expect(acesso.aberto()).toBe(true)
  })

  it('restaurar: guarda o estado atual, troca o banco e deixa fechado para reiniciar', async () => {
    const s = servico()
    await s.fazerAgora()
    criarCliente(acesso.obterDb(), { tipo: 'pessoa', nome: 'Bia', telefone: '1' }, '2026-12-20')
    agora = '2026-12-20T16:00'
    await s.restaurar('local:2026-12-20-1230')
    expect(acesso.aberto()).toBe(false)
    expect(existsSync(join(backups, 'antes-da-restauracao-2026-12-20-1600', 'rassan.db'))).toBe(true)
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
    expect(acesso.obterDb().prepare('SELECT nome FROM clientes ORDER BY id').pluck().all()).toEqual(['Ana'])
  })

  it('listar mostra os backups locais', async () => {
    const s = servico()
    await s.fazerAgora()
    expect(s.listar().map((i) => i.id)).toEqual(['local:2026-12-20-1230'])
  })
})
