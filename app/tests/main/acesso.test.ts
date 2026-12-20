// @vitest-environment node
import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync, unlinkSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { criarServicoAcesso } from '@/main/acesso'


let raiz: string
let servicos: ReturnType<typeof criarServicoAcesso>[] = []

function novo() {
  const s = criarServicoAcesso(raiz)
  servicos.push(s)
  return s
}

beforeEach(() => {
  raiz = join(mkdtempSync(join(tmpdir(), 'rassan-acesso-')), 'Dados')
  servicos = []
})
afterEach(() => {
  servicos.forEach((s) => s.fechar())
  rmSync(join(raiz, '..'), { recursive: true, force: true })
})

describe('acesso', () => {
  it('sem chaves nem banco: primeiro acesso', async () => {
    expect(await novo().estadoInicial()).toBe('primeiro_acesso')
  })

  it('criar → fechar → reabrir → entrar', async () => {
    const a = novo()
    const { codigoRecuperacao } = await a.criarAcesso('senha-bem-forte')
    expect(codigoRecuperacao).toMatch(/^([A-Z0-9]{5}-){4}[A-Z0-9]{5}$/)
    expect(existsSync(join(raiz, 'chaves.json'))).toBe(true)
    expect(existsSync(join(raiz, 'rassan.db'))).toBe(true)
    expect(readdirSync(raiz).some((n) => n.endsWith('.tmp'))).toBe(false)
    expect(a.aberto()).toBe(true)
    a.fechar()
    expect(a.aberto()).toBe(false)

    const b = novo()
    expect(await b.estadoInicial()).toBe('bloqueado')
    expect(await b.entrar('senha-bem-forte')).toEqual({ ok: true })
    expect(b.aberto()).toBe(true)
  })

  it('rejeita senha curta e não cria nada', async () => {
    await expect(novo().criarAcesso('1234567')).rejects.toThrow()
    expect(existsSync(join(raiz, 'chaves.json'))).toBe(false)
  })

  it('não recria acesso por cima de dados existentes', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    a.fechar()
    const antes = readFileSync(join(raiz, 'chaves.json'), 'utf8')
    await expect(novo().criarAcesso('outra-senha-123')).rejects.toThrow()
    expect(readFileSync(join(raiz, 'chaves.json'), 'utf8')).toBe(antes)
  })

  it('senha errada', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    a.fechar()
    const b = novo()
    expect(await b.entrar('senha-errada-1')).toEqual({ ok: false, motivo: 'senha_incorreta' })
    expect(b.aberto()).toBe(false)
  })

  it('chaves presentes e banco ausente: banco_ilegivel sem criar banco', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    a.fechar()
    unlinkSync(join(raiz, 'rassan.db'))
    const b = novo()
    expect(await b.estadoInicial()).toBe('bloqueado')
    expect(await b.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'banco_ilegivel' })
    expect(existsSync(join(raiz, 'rassan.db'))).toBe(false)
  })

  it('chaves presentes e banco vazio: banco_ilegivel e arquivo intacto', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    a.fechar()
    writeFileSync(join(raiz, 'rassan.db'), '')
    const b = novo()
    expect(await b.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'banco_ilegivel' })
    expect(readFileSync(join(raiz, 'rassan.db')).length).toBe(0)
  })

  it('chaves.json corrompido: chaves_invalidas, sem sobrescrever', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    a.fechar()
    writeFileSync(join(raiz, 'chaves.json'), '{lixo')
    const b = novo()
    expect(await b.estadoInicial()).toBe('bloqueado')
    expect(await b.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'chaves_invalidas' })
    expect(readFileSync(join(raiz, 'chaves.json'), 'utf8')).toBe('{lixo')
  })

  it('só o banco existe (chaves sumiram): bloqueado, não primeiro acesso', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    a.fechar()
    unlinkSync(join(raiz, 'chaves.json'))
    expect(await novo().estadoInicial()).toBe('bloqueado')
  })

  it('chaves.json faltando com o banco presente: chaves_ausentes (diferente de corrompido), nada é criado', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    a.fechar()
    unlinkSync(join(raiz, 'chaves.json'))
    const b = novo()
    expect(await b.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'chaves_ausentes' })
    expect(await b.entrarComCodigo('AAAAA-AAAAA-AAAAA-AAAAA-AAAAA', 'senha-nova-123')).toEqual({ ok: false, motivo: 'chaves_ausentes' })
    expect(await b.trocarSenha('senha-bem-forte', 'senha-nova-123')).toEqual({ ok: false, motivo: 'chaves_ausentes' })
    expect(existsSync(join(raiz, 'chaves.json'))).toBe(false)
    expect(b.aberto()).toBe(false)
  })

  it('código de recuperação define nova senha; a antiga deixa de valer', async () => {
    const a = novo()
    const { codigoRecuperacao } = await a.criarAcesso('senha-bem-forte')
    a.fechar()
    const b = novo()
    expect(await b.entrarComCodigo('AAAAA-AAAAA-AAAAA-AAAAA-AAAAA', 'nova-senha-123')).toEqual({
      ok: false,
      motivo: 'codigo_incorreto'
    })
    expect(await b.entrarComCodigo(codigoRecuperacao, 'curta')).toEqual({ ok: false, motivo: 'senha_curta' })
    expect(await b.entrarComCodigo(codigoRecuperacao.toLowerCase(), 'nova-senha-123')).toEqual({ ok: true })
    b.fechar()
    const c = novo()
    expect(await c.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'senha_incorreta' })
    expect(await c.entrar('nova-senha-123')).toEqual({ ok: true })
  })

  it('código com banco ausente: banco_ilegivel e chaves não mudam', async () => {
    const a = novo()
    const { codigoRecuperacao } = await a.criarAcesso('senha-bem-forte')
    a.fechar()
    unlinkSync(join(raiz, 'rassan.db'))
    const antes = readFileSync(join(raiz, 'chaves.json'), 'utf8')
    const r = await novo().entrarComCodigo(codigoRecuperacao, 'nova-senha-123')
    expect(r).toEqual({ ok: false, motivo: 'banco_ilegivel' })
    expect(readFileSync(join(raiz, 'chaves.json'), 'utf8')).toBe(antes)
  })

  it('trocarSenha exige a atual e mínimo de 8', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    expect(await a.trocarSenha('errada-errada', 'nova-senha-123')).toEqual({ ok: false, motivo: 'senha_incorreta' })
    expect(await a.trocarSenha('senha-bem-forte', 'curta')).toEqual({ ok: false, motivo: 'senha_curta' })
    expect(await a.trocarSenha('senha-bem-forte', 'nova-senha-123')).toEqual({ ok: true })
    a.fechar()
    const b = novo()
    expect(await b.entrar('nova-senha-123')).toEqual({ ok: true })
  })
})

describe('acesso: chave e banco fechado para restaurar', () => {
  it('obterChave devolve a chave mestra (cópia) enquanto aberto e falha fechado', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    const k = a.obterChave()
    expect(k.length).toBe(32)
    const { abrirBanco } = await import('@/main/banco')
    a.fechar()
    expect(() => a.obterChave()).toThrow()
    abrirBanco(join(raiz, 'rassan.db'), k).close()
  })

  it('comBancoFechado: fecha durante a tarefa e, se der certo, deixa fechado', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    let abertoDurante: boolean | null = null
    const r = await a.comBancoFechado(async (chave) => {
      abertoDurante = a.aberto()
      expect(chave.length).toBe(32)
      return 'ok'
    })
    expect(r).toBe('ok')
    expect(abertoDurante).toBe(false)
    expect(a.aberto()).toBe(false)
  })

  it('comBancoFechado: se a tarefa falhar, reabre o banco e repassa o erro', async () => {
    const a = novo()
    await a.criarAcesso('senha-bem-forte')
    await expect(a.comBancoFechado(async () => { throw new Error('falhou') })).rejects.toThrow('falhou')
    expect(a.aberto()).toBe(true)
    a.obterDb().prepare('SELECT count(*) FROM clientes').get()
  })

  it('comBancoFechado sem banco aberto: recusa', async () => {
    await expect(novo().comBancoFechado(async () => 1)).rejects.toThrow()
  })
})
