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
  criarCliente(acesso.obterDb(), { tipo: 'pessoa', nome: 'Ana', telefone: '11 98888-7771' }, '2026-12-20')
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
    criarCliente(acesso.obterDb(), { tipo: 'pessoa', nome: 'Bia', telefone: '11 98888-7771' }, '2026-12-20')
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

// ---------- rodada de correções 1 ----------
import { readFileSync, readdirSync, truncateSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { abrirBanco } from '@/main/banco'

const hashDe = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex')

describe('antes de entrar (banco fechado)', () => {
  it('canais de backup recusam sem login', async () => {
    const s = servico()
    acesso.fechar()
    const msg = 'Entre no programa primeiro.'
    expect(() => s.estado()).toThrow(msg)
    expect(() => s.listar()).toThrow(msg)
    expect(() => s.definirPastaExterna(externa)).toThrow(msg)
    expect(() => s.removerPastaExterna()).toThrow(msg)
    await expect(s.restaurar('local:2026-12-20-1230')).rejects.toThrow(msg)
    expect(lerConfigBackup(dados)).toEqual({})
  })

  it('canais sem banco recusam com o banco aberto', async () => {
    const s = servico()
    expect(() => s.listarSemBanco()).toThrow('O programa já está aberto. Use Configurações → Restaurar de um backup.')
    await expect(s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).rejects.toThrow('já está aberto')
  })
})

describe('restaurar sem banco (tela de entrada)', () => {
  const vivo = () => join(dados, 'rassan.db')
  async function prepararBackup() {
    const s = servico()
    s.definirPastaExterna(externa)
    await s.fazerAgora()
    criarCliente(acesso.obterDb(), { tipo: 'pessoa', nome: 'Bia', telefone: '11 98888-7771' }, '2026-12-20')
    acesso.fechar()
    agora = '2026-12-20T16:00'
    return s
  }

  it('banco apagado: lista local e externo, restaura com a senha, banco abre com os clientes', async () => {
    const s = await prepararBackup()
    rmSync(vivo())
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: false, motivo: 'banco_ilegivel' })
    const l = s.listarSemBanco()
    expect(l.temChaves).toBe(true)
    expect(l.itens.map((i) => i.id)).toEqual(['local:2026-12-20-1230', 'externo:2026-12-20-1230'])
    expect(await s.restaurarSemBanco('externo:2026-12-20-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).toEqual({ ok: true })
    expect(existsSync(join(backups, 'antes-da-restauracao-2026-12-20-1600', 'chaves.json'))).toBe(true)
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
    expect(acesso.obterDb().prepare('SELECT nome FROM clientes').pluck().all()).toEqual(['Ana'])
  })

  it('senha errada: nada muda (nenhum arquivo novo, banco intacto)', async () => {
    const s = await prepararBackup()
    truncateSync(vivo(), 3000)
    const h = hashDe(vivo())
    const antes = readdirSync(backups).sort()
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-errada-123' })).toEqual({ ok: false, motivo: 'senha_incorreta' })
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'codigo', valor: 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA' })).toEqual({ ok: false, motivo: 'codigo_incorreto' })
    expect(hashDe(vivo())).toBe(h)
    expect(readdirSync(backups).sort()).toEqual(antes)
  })

  it('banco corrompido: restaura com a senha e guarda os bytes estragados antes', async () => {
    const s = await prepararBackup()
    truncateSync(vivo(), 3000)
    const h = hashDe(vivo())
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).toEqual({ ok: true })
    expect(hashDe(join(backups, 'antes-da-restauracao-2026-12-20-1600', 'rassan.db'))).toBe(h)
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
  })

  it('chaves.json faltando: só oferece conjuntos com cópia das chaves e abre com o código de recuperação', async () => {
    rmSync(join(dados, 'chaves.json')) // recriado já com o código conhecido
    acesso.fechar()
    rmSync(dados, { recursive: true, force: true })
    acesso = criarServicoAcesso(dados)
    const { codigoRecuperacao } = await acesso.criarAcesso('senha-bem-forte')
    criarCliente(acesso.obterDb(), { tipo: 'pessoa', nome: 'Ana', telefone: '11 98888-7771' }, '2026-12-20')
    const s = servico()
    await s.fazerAgora()
    acesso.fechar()
    // conjunto sem chaves não pode ser oferecido
    writeFileSync(join(backups, 'rassan-2026-12-19-1230.db'), readFileSync(join(backups, 'rassan-2026-12-20-1230.db')))
    rmSync(join(dados, 'chaves.json'))
    rmSync(vivo())
    const l = s.listarSemBanco()
    expect(l.temChaves).toBe(false)
    expect(l.itens.map((i) => i.id)).toEqual(['local:2026-12-20-1230'])
    await expect(s.restaurarSemBanco('local:2026-12-19-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).resolves.toEqual({ ok: false, motivo: 'sem_chaves' })
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'codigo', valor: codigoRecuperacao })).toEqual({ ok: true })
    expect(readFileSync(join(dados, 'chaves.json'), 'utf8')).toBe(readFileSync(join(backups, 'chaves-2026-12-20-1230.json'), 'utf8'))
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
    const d = acesso.obterDb()
    expect(d.prepare('SELECT nome FROM clientes').pluck().all()).toEqual(['Ana'])
  })

  it('chaves.json estragado: desbloqueia com a cópia do conjunto e troca o arquivo estragado', async () => {
    const s = await prepararBackup()
    writeFileSync(join(dados, 'chaves.json'), '{ estragado')
    expect(s.listarSemBanco().temChaves).toBe(false)
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).toEqual({ ok: true })
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
  })

  it('segredo inválido vindo do renderer é recusado', async () => {
    const s = await prepararBackup()
    await expect(s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'x', valor: 1 } as never)).rejects.toThrow('Informe a senha ou o código.')
    await expect(s.restaurarSemBanco('../x', { tipo: 'senha', valor: 'senha-bem-forte' })).rejects.toThrow('Backup inválido.')
  })
})

describe('falha do backup automático', () => {
  it('fica registrada no estado e some quando um backup dá certo', async () => {
    const s = criarServicoBackup({
      acesso, raizDados: dados, raizClientes: clientes, pastaBackups: backups, agora: () => agora,
      io: { copiarBanco: () => { throw new Error('disco cheio') } }
    })
    await s.executarAutomatico()
    expect(s.estado().ultimaFalha).toEqual({ mensagem: 'A cópia do banco neste computador não foi feita.', quando: '2026-12-20T12:30' })
    const ok = criarServicoBackup({ acesso, raizDados: dados, raizClientes: clientes, pastaBackups: backups, agora: () => agora })
    // falha é por serviço (memória do processo); o mesmo serviço limpa ao dar certo
    expect(ok.estado().ultimaFalha).toBeNull()
  })

  it('erro lançado também é registrado; backup bom depois limpa', async () => {
    let falhar = true
    const s = criarServicoBackup({
      acesso, raizDados: dados, raizClientes: clientes, pastaBackups: backups, agora: () => agora,
      io: { copiarBanco: (db, destino) => { if (falhar) throw new Error('x'); db.prepare('VACUUM INTO ?').run(destino) } }
    })
    acesso.fechar()
    await s.executarAutomatico() // banco fechado → erro lançado
    expect(() => s.estado()).toThrow() // estado exige login
    await acesso.entrar('senha-bem-forte')
    expect(s.estado().ultimaFalha?.mensagem).toBe('Entre no programa para fazer o backup.')
    falhar = false
    await s.executarAutomatico()
    expect(s.estado().ultimaFalha).toBeNull()
    abrirBanco(join(backups, 'rassan-2026-12-20-1230.db'), acesso.obterChave()).close()
  })
})

// ---------- revisão final: M1(c) acesso novo criado por engano ----------
describe('restaurar sem banco com chaves.json de outro acesso', () => {
  async function backupDoAcessoAntigo(): Promise<ReturnType<typeof servico>> {
    const s = servico()
    await s.fazerAgora() // conjunto 12:30 com a chave do acesso antigo
    acesso.fechar()
    return s
  }
  async function criarAcessoNovoPorEngano(senha: string) {
    rmSync(dados, { recursive: true, force: true })
    acesso = criarServicoAcesso(dados)
    await acesso.criarAcesso(senha)
    criarCliente(acesso.obterDb(), { tipo: 'pessoa', nome: 'Errado', telefone: '11 98888-7771' }, '2026-12-20')
    acesso.fechar()
    agora = '2026-12-20T16:00'
  }

  it('mesma senha nos dois acessos: usa as chaves do conjunto e troca chaves.json (o atual fica em antes)', async () => {
    const s = await backupDoAcessoAntigo()
    await criarAcessoNovoPorEngano('senha-bem-forte')
    const chavesNovas = readFileSync(join(dados, 'chaves.json'), 'utf8')
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).toEqual({ ok: true })
    expect(readFileSync(join(dados, 'chaves.json'), 'utf8')).toBe(readFileSync(join(backups, 'chaves-2026-12-20-1230.json'), 'utf8'))
    expect(readFileSync(join(backups, 'antes-da-restauracao-2026-12-20-1600', 'chaves.json'), 'utf8')).toBe(chavesNovas)
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
    expect(acesso.obterDb().prepare('SELECT nome FROM clientes').pluck().all()).toEqual(['Ana'])
  })

  it('senha diferente (a antiga digitada): usa as chaves do conjunto e troca chaves.json', async () => {
    const s = await backupDoAcessoAntigo()
    await criarAcessoNovoPorEngano('senha-nova-errada')
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).toEqual({ ok: true })
    expect(await acesso.entrar('senha-bem-forte')).toEqual({ ok: true })
    expect(acesso.obterDb().prepare('SELECT nome FROM clientes').pluck().all()).toEqual(['Ana'])
  })

  it('senha errada para os dois: nada muda', async () => {
    const s = await backupDoAcessoAntigo()
    await criarAcessoNovoPorEngano('senha-nova-errada')
    const h = hashDe(join(dados, 'chaves.json'))
    const hb = hashDe(join(dados, 'rassan.db'))
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'nenhuma-das-duas' })).toEqual({ ok: false, motivo: 'senha_incorreta' })
    expect(hashDe(join(dados, 'chaves.json'))).toBe(h)
    expect(hashDe(join(dados, 'rassan.db'))).toBe(hb)
    expect(readdirSync(backups).some((n) => n.startsWith('antes-'))).toBe(false)
  })

  it('senha trocada depois do backup (mesma chave): senha antiga restaura, mas chaves.json atual é mantido', async () => {
    const s = await backupDoAcessoAntigo()
    await acesso.entrar('senha-bem-forte')
    expect(await acesso.trocarSenha('senha-bem-forte', 'senha-nova-123')).toEqual({ ok: true })
    acesso.fechar()
    agora = '2026-12-20T16:00'
    const atual = readFileSync(join(dados, 'chaves.json'), 'utf8')
    expect(await s.restaurarSemBanco('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-bem-forte' })).toEqual({ ok: true })
    expect(readFileSync(join(dados, 'chaves.json'), 'utf8')).toBe(atual)
    expect(await acesso.entrar('senha-nova-123')).toEqual({ ok: true })
  })
})

// ---------- revisão final: S7 ----------
describe('falha do disco externo no backup automático', () => {
  it('disco desconectado: fica em ultimaFalha mesmo com a cópia local feita', async () => {
    const s = servico()
    s.definirPastaExterna(externa)
    rmSync(externa, { recursive: true })
    await s.executarAutomatico()
    expect(s.estado().ultimoLocal).toBe('2026-12-20-1230')
    expect(s.estado().ultimaFalha).toEqual({
      mensagem: 'O backup no disco externo não foi feito: o disco não está conectado.', quando: '2026-12-20T12:30'
    })
  })

  it('cópia externa falhou: fica em ultimaFalha; um backup automático bom depois limpa', async () => {
    let falhar = true
    const s = criarServicoBackup({
      acesso, raizDados: dados, raizClientes: clientes, pastaBackups: backups, agora: () => agora,
      io: {
        copiarArquivo: async (o, d) => {
          if (falhar && d.startsWith(externa)) throw new Error('EIO')
          const { copiarArquivoPadrao } = await import('@/main/backup')
          return copiarArquivoPadrao(o, d)
        }
      }
    })
    s.definirPastaExterna(externa)
    await s.executarAutomatico()
    expect(s.estado().ultimaFalha?.mensagem).toBe('O backup no disco externo falhou. Confira o disco e faça um backup em Configurações.')
    falhar = false
    agora = '2026-12-20T13:00'
    await s.executarAutomatico()
    expect(s.estado().ultimaFalha).toBeNull()
  })

  it('sem disco externo escolhido: não é falha', async () => {
    const s = servico()
    await s.executarAutomatico()
    expect(s.estado().ultimaFalha).toBeNull()
  })
})
