// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3-multiple-ciphers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import {
  agendarBackups, comLimite, copiarArquivoPadrao, criarSaidaComBackup, espelharPdfs, estadoBackup, executarBackup,
  gravarConfigBackup, lerConfigBackup, listarBackups, pastaExternaPermitida, resolverBackup, restaurar, umaDeCadaVez,
  verificarCopia, type IoBackup, type Instante, type Relogio
} from '@/main/backup'
import { NOME_BANCO, NOME_CHAVES } from '@/main/config'
import { criarCliente } from '@/main/repos/clientes'

const MAGICA = Buffer.from('SQLite format 3\0', 'latin1')
const hash = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex')

let raiz: string
let dados: string
let clientes: string
let backups: string
let externa: string
let chave: Buffer
let db: Db

function fotografar(pasta: string): Record<string, string> {
  const r: Record<string, string> = {}
  const andar = (p: string, rel: string) => {
    for (const n of readdirSync(p, { withFileTypes: true })) {
      const c = join(p, n.name)
      if (n.isDirectory()) andar(c, rel + n.name + '/')
      else r[rel + n.name] = hash(c)
    }
  }
  if (existsSync(pasta)) andar(pasta, '')
  return r
}

const novoCliente = (nome: string) => criarCliente(db, { tipo: 'pessoa', nome, telefone: '11 98888-7777' }, '2026-12-20').id
const nomesClientes = (d: Db) => d.prepare('SELECT nome FROM clientes ORDER BY id').pluck().all() as string[]

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'rassan-bkp-'))
  dados = join(raiz, 'Dados')
  clientes = join(raiz, 'Clientes')
  backups = join(raiz, 'Backups')
  externa = join(raiz, 'Externo')
  for (const p of [dados, clientes, externa]) mkdirSync(p)
  chave = randomBytes(32)
  db = abrirBanco(join(dados, NOME_BANCO), chave, { criar: true })
  migrar(db)
  writeFileSync(join(dados, NOME_CHAVES), '{"versao":1,"teste":"chaves de teste"}')
})
afterEach(() => {
  try {
    db.close()
  } catch {
    // já fechado
  }
  rmSync(raiz, { recursive: true, force: true })
})

const op = (o: Partial<Parameters<typeof executarBackup>[0]> = {}) => ({
  db, chaveMestra: chave, raizDados: dados, raizClientes: clientes, pastaBackups: backups, agora: '2026-12-20T12:30', ...o
})

describe('executarBackup: cópia do banco', () => {
  it('grava rassan-AAAA-MM-DD-HHMM.db criptografado com a mesma chave e chaves-AAAA-MM-DD-HHMM.json', async () => {
    novoCliente('Maria Sigilosa')
    const r = await executarBackup(op())
    expect(r).toMatchObject({ local: true, externo: false, conferido: true, arquivo: 'rassan-2026-12-20-1230.db' })
    const copia = join(backups, 'rassan-2026-12-20-1230.db')
    const bytes = readFileSync(copia)
    expect(bytes.subarray(0, 16).equals(MAGICA)).toBe(false)
    expect(bytes.includes(Buffer.from('Maria Sigilosa'))).toBe(false)
    expect(() => abrirBanco(copia, randomBytes(32))).toThrow()
    expect(() => {
      const semChave = new Database(copia, { readonly: true, fileMustExist: true })
      try {
        semChave.prepare('SELECT count(*) FROM sqlite_master').get()
      } finally {
        semChave.close()
      }
    }).toThrow()
    const aberto = abrirBanco(copia, chave)
    expect(nomesClientes(aberto)).toEqual(['Maria Sigilosa'])
    aberto.close()
    expect(readFileSync(join(backups, 'chaves-2026-12-20-1230.json'), 'utf8')).toBe(readFileSync(join(dados, NOME_CHAVES), 'utf8'))
    expect(readdirSync(backups).filter((n) => n.endsWith('.tmp'))).toEqual([])
  })

  it('o banco ao vivo continua aberto e utilizável depois do backup', async () => {
    novoCliente('Ana')
    await executarBackup(op())
    novoCliente('Bia')
    expect(nomesClientes(db)).toEqual(['Ana', 'Bia'])
  })

  it('dois backups no mesmo minuto: o segundo substitui o primeiro só depois de conferido', async () => {
    novoCliente('Ana')
    await executarBackup(op())
    novoCliente('Bia')
    const r = await executarBackup(op())
    expect(r.conferido).toBe(true)
    const aberto = abrirBanco(join(backups, 'rassan-2026-12-20-1230.db'), chave)
    expect(nomesClientes(aberto)).toEqual(['Ana', 'Bia'])
    aberto.close()
  })

  it('falha no meio da cópia local: cópias anteriores idênticas, .tmp removido, local:false', async () => {
    novoCliente('Ana')
    await executarBackup(op({ agora: '2026-12-19T12:30' }))
    const antes = fotografar(backups)
    const io: IoBackup = {
      copiarBanco: (_db, destino) => {
        writeFileSync(destino, 'metade de um arquivo')
        throw new Error('programa fechado no meio')
      }
    }
    const r = await executarBackup(op({ io }))
    expect(r).toMatchObject({ local: false, conferido: false })
    expect(fotografar(backups)).toEqual(antes)
  })

  it('cópia truncada não passa na conferência: conferido:false, nada é podado e nenhum arquivo novo fica', async () => {
    novoCliente('Ana')
    // 12 conjuntos antigos que a retenção apagaria
    for (let d = 1; d <= 12; d++) await executarBackup(op({ agora: `2026-09-${String(d).padStart(2, '0')}T12:30` }))
    const antes = fotografar(backups)
    const io: IoBackup = {
      copiarBanco: (banco, destino) => {
        banco.prepare('VACUUM INTO ?').run(destino)
        truncateSync(destino, 3000)
      }
    }
    const r = await executarBackup(op({ io }))
    expect(r).toMatchObject({ local: false, conferido: false })
    expect(fotografar(backups)).toEqual(antes)
  })

  it('poda só depois de conferir, só arquivos no padrão exato, nunca o mais novo', async () => {
    novoCliente('Ana')
    for (let d = 1; d <= 12; d++) await executarBackup(op({ agora: `2026-09-${String(d).padStart(2, '0')}T12:30` }))
    mkdirSync(join(backups, 'outra-pasta'))
    for (const n of ['notas.txt', 'rassan-velho.db', 'rassan-2026-09-01-1230.db.bak', 'chaves.json']) writeFileSync(join(backups, n), 'x')
    const r = await executarBackup(op())
    expect(r.conferido).toBe(true)
    const nomes = readdirSync(backups).sort()
    // setembro inteiro é anterior a 2 meses: fica só a mais antiga (01/09) + a nova
    expect(nomes.filter((n) => /^rassan-\d/.test(n) && n.endsWith('.db'))).toEqual(['rassan-2026-09-01-1230.db', 'rassan-2026-12-20-1230.db'])
    expect(nomes.filter((n) => n.startsWith('chaves-'))).toEqual(['chaves-2026-09-01-1230.json', 'chaves-2026-12-20-1230.json'])
    for (const n of ['notas.txt', 'rassan-velho.db', 'rassan-2026-09-01-1230.db.bak', 'chaves.json', 'outra-pasta']) {
      expect(nomes).toContain(n)
    }
  })

  it('falha ao apagar uma cópia velha é avisada, mas não derruba o backup', async () => {
    novoCliente('Ana')
    await executarBackup(op({ agora: '2026-09-01T12:30' }))
    await executarBackup(op({ agora: '2026-09-02T12:30' }))
    const io: IoBackup = { apagar: async () => { throw new Error('arquivo em uso') } }
    const r = await executarBackup(op({ io }))
    expect(r).toMatchObject({ local: true, conferido: true })
    expect(r.avisos.join(' ')).toMatch(/não foi possível apagar/i)
    expect(existsSync(join(backups, 'rassan-2026-09-02-1230.db'))).toBe(true)
  })
})

describe('executarBackup: disco externo', () => {
  it('copia o mesmo conjunto e os PDFs para a pasta externa', async () => {
    novoCliente('Ana')
    mkdirSync(join(clientes, 'Ana'))
    writeFileSync(join(clientes, 'Ana', 'a.pdf'), '%PDF-a')
    const r = await executarBackup(op({ pastaExterna: externa }))
    expect(r).toMatchObject({ local: true, externo: true, conferido: true })
    expect(verificarCopia(join(externa, 'rassan-2026-12-20-1230.db'), chave)).toBe(true)
    expect(existsSync(join(externa, 'chaves-2026-12-20-1230.json'))).toBe(true)
    expect(readFileSync(join(externa, 'Clientes', 'Ana', 'a.pdf'), 'utf8')).toBe('%PDF-a')
    expect(readFileSync(join(backups, 'Clientes', 'Ana', 'a.pdf'), 'utf8')).toBe('%PDF-a')
  })

  it('pasta externa ausente (disco desconectado): externo:false sem erro e sem criar a pasta', async () => {
    const ausente = join(raiz, 'E-desconectado')
    const r = await executarBackup(op({ pastaExterna: ausente }))
    expect(r).toMatchObject({ local: true, externo: false, conferido: true })
    expect(existsSync(ausente)).toBe(false)
  })

  it('pasta externa que é um arquivo: externo:false sem erro', async () => {
    const arquivo = join(raiz, 'nao-pasta')
    writeFileSync(arquivo, 'x')
    const r = await executarBackup(op({ pastaExterna: arquivo }))
    expect(r).toMatchObject({ local: true, externo: false })
  })

  it('falha no meio da cópia externa: cópias externas anteriores idênticas, sem .tmp, local ok', async () => {
    novoCliente('Ana')
    await executarBackup(op({ pastaExterna: externa, agora: '2026-12-19T12:30' }))
    const antesExterno = fotografar(externa)
    const io: IoBackup = {
      copiarArquivo: async (origem, destino) => {
        if (destino.startsWith(externa)) {
          writeFileSync(destino, 'pedaço')
          throw new Error('dispositivo removido')
        }
        return copiarArquivoPadrao(origem, destino)
      }
    }
    const r = await executarBackup(op({ pastaExterna: externa, io }))
    expect(r).toMatchObject({ local: true, externo: false, conferido: true })
    expect(fotografar(externa)).toEqual(antesExterno)
    expect(verificarCopia(join(backups, 'rassan-2026-12-20-1230.db'), chave)).toBe(true)
  })

  it('disco removido no meio (a pasta some): externo:false sem erro, local ok', async () => {
    novoCliente('Ana')
    const io: IoBackup = {
      copiarArquivo: async (origem, destino) => {
        if (destino.startsWith(externa)) {
          rmSync(externa, { recursive: true, force: true })
          throw new Error('ENOENT')
        }
        return copiarArquivoPadrao(origem, destino)
      }
    }
    const r = await executarBackup(op({ pastaExterna: externa, io }))
    expect(r).toMatchObject({ local: true, externo: false, conferido: true })
  })
})

describe('espelharPdfs', () => {
  const origem = () => join(raiz, 'Clientes')
  const destino = () => join(raiz, 'Espelho')

  it('copia só o que é novo ou mudou; nunca apaga nada no espelho', async () => {
    mkdirSync(join(origem(), 'Ana', 'Auto'), { recursive: true })
    writeFileSync(join(origem(), 'Ana', 'Auto', 'a.pdf'), '%PDF-1')
    writeFileSync(join(origem(), 'Ana', 'b.pdf'), '%PDF-2')
    const r1 = await espelharPdfs(origem(), destino())
    expect(r1).toMatchObject({ copiados: 2, falhas: 0 })
    expect(statSync(join(destino(), 'Ana', 'b.pdf')).mtimeMs).toBeCloseTo(statSync(join(origem(), 'Ana', 'b.pdf')).mtimeMs, -1)

    const r2 = await espelharPdfs(origem(), destino())
    expect(r2.copiados).toBe(0)

    writeFileSync(join(origem(), 'Ana', 'b.pdf'), '%PDF-2 alterado') // tamanho diferente
    const futuro = new Date('2027-01-01T00:00:00Z')
    writeFileSync(join(origem(), 'Ana', 'Auto', 'a.pdf'), '%PDF-X') // mesmo tamanho, data diferente
    utimesSync(join(origem(), 'Ana', 'Auto', 'a.pdf'), futuro, futuro)
    rmSync(join(origem(), 'Ana', 'b.pdf'))
    writeFileSync(join(origem(), 'Ana', 'c.pdf'), '%PDF-3')
    writeFileSync(join(destino(), 'Ana', 'meu-arquivo.txt'), 'deixe aqui')
    const r3 = await espelharPdfs(origem(), destino())
    expect(r3.copiados).toBe(2)
    expect(readFileSync(join(destino(), 'Ana', 'Auto', 'a.pdf'), 'utf8')).toBe('%PDF-X')
    expect(readFileSync(join(destino(), 'Ana', 'b.pdf'), 'utf8')).toBe('%PDF-2') // apagado na origem, fica no espelho
    expect(readFileSync(join(destino(), 'Ana', 'meu-arquivo.txt'), 'utf8')).toBe('deixe aqui')
    expect(existsSync(join(destino(), 'Ana', 'c.pdf'))).toBe(true)
  })

  it('ignora atalhos (symlinks) e conta falhas sem parar', async () => {
    mkdirSync(join(origem(), 'Ana'), { recursive: true })
    writeFileSync(join(origem(), 'Ana', 'bom.pdf'), '%PDF-ok')
    writeFileSync(join(origem(), 'Ana', 'ruim.pdf'), '%PDF-ruim')
    const fora = join(raiz, 'fora.pdf')
    writeFileSync(fora, 'segredo')
    symlinkSync(fora, join(origem(), 'Ana', 'atalho.pdf'))
    symlinkSync(raiz, join(origem(), 'Ana', 'pasta-atalho'))
    const io: IoBackup = {
      copiarArquivo: async (o, d) => {
        if (o.endsWith('ruim.pdf')) throw new Error('EACCES')
        return copiarArquivoPadrao(o, d)
      }
    }
    const r = await espelharPdfs(origem(), destino(), io)
    expect(r).toMatchObject({ copiados: 1, falhas: 1, abortado: false })
    expect(existsSync(join(destino(), 'Ana', 'atalho.pdf'))).toBe(false)
    expect(existsSync(join(destino(), 'Ana', 'pasta-atalho'))).toBe(false)
    expect(readdirSync(join(destino(), 'Ana')).filter((n) => n.includes('tmp'))).toEqual([])
  })

  it('pasta de clientes ainda inexistente: nada a copiar, sem erro', async () => {
    const r = await espelharPdfs(join(raiz, 'nao-existe'), destino())
    expect(r).toMatchObject({ copiados: 0, falhas: 0, abortado: false })
  })
})

describe('verificarCopia', () => {
  let copia: string
  beforeEach(async () => {
    for (let i = 0; i < 40; i++) novoCliente('Cliente ' + i)
    await executarBackup(op())
    copia = join(backups, 'rassan-2026-12-20-1230.db')
  })

  it('aceita a cópia boa com a chave certa', () => {
    expect(verificarCopia(copia, chave)).toBe(true)
  })
  it('recusa com chave errada', () => {
    expect(verificarCopia(copia, randomBytes(32))).toBe(false)
  })
  it('recusa arquivo truncado', () => {
    truncateSync(copia, 4096)
    expect(verificarCopia(copia, chave)).toBe(false)
  })
  it('recusa lixo, arquivo vazio e arquivo ausente', () => {
    const lixo = join(raiz, 'lixo.db')
    writeFileSync(lixo, randomBytes(8192))
    expect(verificarCopia(lixo, chave)).toBe(false)
    writeFileSync(lixo, '')
    expect(verificarCopia(lixo, chave)).toBe(false)
    expect(verificarCopia(join(raiz, 'nada.db'), chave)).toBe(false)
  })
  it('recusa banco SEM criptografia, mesmo que abra', () => {
    const claro = join(raiz, 'claro.db')
    const d = new Database(claro)
    d.exec('CREATE TABLE clientes (id INTEGER PRIMARY KEY, nome TEXT)')
    d.close()
    expect(verificarCopia(claro, chave)).toBe(false)
  })
  it('não altera o arquivo conferido', () => {
    const antes = hash(copia)
    verificarCopia(copia, chave)
    expect(hash(copia)).toBe(antes)
    expect(readdirSync(backups).filter((n) => n.includes('-journal') || n.includes('-wal'))).toEqual([])
  })
})

describe('restaurar', () => {
  let copia: string
  const vivo = () => join(dados, NOME_BANCO)
  beforeEach(async () => {
    novoCliente('Ana')
    await executarBackup(op({ agora: '2026-12-19T12:30' }))
    copia = join(backups, 'rassan-2026-12-19-1230.db')
    novoCliente('Bia (depois do backup)')
    db.close()
  })

  it('guarda o estado atual em antes-da-restauracao-AAAA-MM-DD-HHMM e o banco restaurado abre', async () => {
    const r = await restaurar({ copia, raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05' })
    const antes = join(backups, 'antes-da-restauracao-2026-12-20-1505')
    expect(r.pastaAntes).toBe(antes)
    expect(verificarCopia(join(antes, NOME_BANCO), chave)).toBe(true)
    const salvo = abrirBanco(join(antes, NOME_BANCO), chave)
    expect(nomesClientes(salvo)).toEqual(['Ana', 'Bia (depois do backup)'])
    salvo.close()
    expect(readFileSync(join(antes, NOME_CHAVES), 'utf8')).toBe(readFileSync(join(dados, NOME_CHAVES), 'utf8'))
    const restaurado = abrirBanco(vivo(), chave)
    expect(nomesClientes(restaurado)).toEqual(['Ana'])
    restaurado.close()
    expect(readdirSync(dados).filter((n) => n.endsWith('.tmp'))).toEqual([])
  })

  it('não troca chaves.json quando ele existe', async () => {
    const h = hash(join(dados, NOME_CHAVES))
    writeFileSync(join(backups, 'chaves-2026-12-19-1230.json'), '{"outra":"versão"}')
    await restaurar({ copia, chavesDaCopia: join(backups, 'chaves-2026-12-19-1230.json'), raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05' })
    expect(hash(join(dados, NOME_CHAVES))).toBe(h)
  })

  it('sem chaves.json, restaura também a cópia das chaves do conjunto', async () => {
    const original = readFileSync(join(dados, NOME_CHAVES), 'utf8')
    rmSync(join(dados, NOME_CHAVES))
    await restaurar({ copia, chavesDaCopia: join(backups, 'chaves-2026-12-19-1230.json'), raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05' })
    expect(readFileSync(join(dados, NOME_CHAVES), 'utf8')).toBe(original)
  })

  it('banco atual apagado: restaura assim mesmo (o estado anterior guarda só as chaves)', async () => {
    rmSync(vivo())
    const r = await restaurar({ copia, raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05' })
    expect(existsSync(join(r.pastaAntes, NOME_CHAVES))).toBe(true)
    const restaurado = abrirBanco(vivo(), chave)
    expect(nomesClientes(restaurado)).toEqual(['Ana'])
    restaurado.close()
  })

  it('banco atual corrompido: guarda os bytes como estão e restaura', async () => {
    truncateSync(vivo(), 3000)
    const h = hash(vivo())
    writeFileSync(`${vivo()}-journal`, 'diário velho')
    const r = await restaurar({ copia, raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05' })
    expect(hash(join(r.pastaAntes, NOME_BANCO))).toBe(h)
    expect(readFileSync(join(r.pastaAntes, `${NOME_BANCO}-journal`), 'utf8')).toBe('diário velho')
    expect(existsSync(`${vivo()}-journal`)).toBe(false) // um diário velho não pode ser aplicado sobre o banco restaurado
    const restaurado = abrirBanco(vivo(), chave)
    expect(nomesClientes(restaurado)).toEqual(['Ana'])
    restaurado.close()
  })

  it('recusa cópia com chave errada sem tocar em nada', async () => {
    const h = hash(vivo())
    const antes = fotografar(backups)
    await expect(restaurar({ copia, raizDados: dados, pastaBackups: backups, chaveMestra: randomBytes(32), agora: '2026-12-20T15:05' }))
      .rejects.toThrow(/não abre|danificad/i)
    expect(hash(vivo())).toBe(h)
    expect(fotografar(backups)).toEqual(antes)
  })

  it('recusa cópia corrompida sem tocar no banco atual', async () => {
    truncateSync(copia, 2048)
    const h = hash(vivo())
    await expect(restaurar({ copia, raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05' })).rejects.toThrow()
    expect(hash(vivo())).toBe(h)
  })

  it('falha antes da troca final: banco atual intacto e sem .tmp', async () => {
    const h = hash(vivo())
    const io: IoBackup = {
      copiarArquivo: async (origem, destino) => {
        if (destino.startsWith(dados)) {
          writeFileSync(destino, 'meio')
          throw new Error('disco cheio')
        }
        return copiarArquivoPadrao(origem, destino)
      }
    }
    await expect(restaurar({ copia, raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05', io })).rejects.toThrow()
    expect(hash(vivo())).toBe(h)
    expect(readdirSync(dados).filter((n) => n.endsWith('.tmp'))).toEqual([])
  })
})

describe('listarBackups e resolverBackup', () => {
  beforeEach(async () => {
    novoCliente('Ana')
    await executarBackup(op({ agora: '2026-12-18T12:30', pastaExterna: externa }))
    await executarBackup(op({ agora: '2026-12-19T12:30' }))
    mkdirSync(join(backups, 'antes-da-restauracao-2026-12-19-1700'))
    writeFileSync(join(backups, 'antes-da-restauracao-2026-12-19-1700', NOME_BANCO), 'x')
  })

  it('lista conjuntos locais, externos e estados anteriores, do mais novo ao mais velho', () => {
    const l = listarBackups({ pastaBackups: backups, pastaExterna: externa })
    expect(l.map((i) => i.id)).toEqual([
      'antes:2026-12-19-1700', 'local:2026-12-19-1230', 'local:2026-12-18-1230', 'externo:2026-12-18-1230'
    ])
  })

  it('sem pasta externa ou com ela desconectada, lista só os locais', () => {
    expect(listarBackups({ pastaBackups: backups }).some((i) => i.origem === 'externo')).toBe(false)
    expect(listarBackups({ pastaBackups: backups, pastaExterna: join(raiz, 'sumiu') }).some((i) => i.origem === 'externo')).toBe(false)
  })

  it('resolve um id para o arquivo dentro das pastas conhecidas', () => {
    expect(resolverBackup('local:2026-12-19-1230', { pastaBackups: backups })).toEqual({
      copia: join(backups, 'rassan-2026-12-19-1230.db'), chaves: join(backups, 'chaves-2026-12-19-1230.json')
    })
    expect(resolverBackup('externo:2026-12-18-1230', { pastaBackups: backups, pastaExterna: externa }).copia)
      .toBe(join(externa, 'rassan-2026-12-18-1230.db'))
    expect(resolverBackup('antes:2026-12-19-1700', { pastaBackups: backups }).copia)
      .toBe(join(backups, 'antes-da-restauracao-2026-12-19-1700', NOME_BANCO))
  })

  it('recusa id inválido, travessia de pasta e backup inexistente', () => {
    for (const id of ['local:../../Dados/rassan', 'local:2026-12-19-1230/../../x', '../rassan.db', join(dados, NOME_BANCO), 7, null]) {
      expect(() => resolverBackup(id, { pastaBackups: backups })).toThrow('Backup inválido.')
    }
    expect(() => resolverBackup('local:2026-01-01-1230', { pastaBackups: backups })).toThrow('Este backup não foi encontrado.')
    expect(() => resolverBackup('externo:2026-12-18-1230', { pastaBackups: backups })).toThrow('Este backup não foi encontrado.')
  })
})

describe('estadoBackup', () => {
  const conjunto = (pasta: string, c: string) => {
    mkdirSync(pasta, { recursive: true })
    writeFileSync(join(pasta, `rassan-${c}.db`), 'x')
  }

  it('deriva o último backup local e externo dos nomes dos arquivos', () => {
    conjunto(backups, '2026-12-19-1230')
    conjunto(backups, '2026-12-20-0905')
    conjunto(externa, '2026-12-15-1230')
    const e = estadoBackup({ pastaBackups: backups, pastaExterna: externa, hoje: '2026-12-20' })
    expect(e).toEqual({
      ultimoLocal: '2026-12-20-0905', ultimoExterno: '2026-12-15-1230', pastaExterna: externa, externoConectado: true,
      externoAtrasado: false, diasSemExterno: 5, diasSemLocal: 0, localAtrasado: false, ultimaFalha: null
    })
  })

  it('exatamente 7 dias sem cópia externa não é atraso; 8 é', () => {
    conjunto(externa, '2026-12-13-1230')
    expect(estadoBackup({ pastaBackups: backups, pastaExterna: externa, hoje: '2026-12-20' })).toMatchObject({ diasSemExterno: 7, externoAtrasado: false })
    expect(estadoBackup({ pastaBackups: backups, pastaExterna: externa, hoje: '2026-12-21' })).toMatchObject({ diasSemExterno: 8, externoAtrasado: true })
  })

  it('disco configurado mas nunca copiado: atrasado', () => {
    expect(estadoBackup({ pastaBackups: backups, pastaExterna: externa, hoje: '2026-12-20' }))
      .toMatchObject({ ultimoExterno: null, externoAtrasado: true, diasSemExterno: null, ultimoLocal: null })
  })

  it('sem disco configurado: não marca atraso', () => {
    expect(estadoBackup({ pastaBackups: backups, hoje: '2026-12-20' }))
      .toMatchObject({ pastaExterna: null, externoConectado: false, externoAtrasado: false, ultimoExterno: null })
  })

  it('disco desconectado usa a última cópia externa conhecida', () => {
    const e = estadoBackup({ pastaBackups: backups, pastaExterna: join(raiz, 'sumiu'), hoje: '2026-12-20', ultimoExternoConhecido: '2026-12-10-1230' })
    expect(e).toMatchObject({ externoConectado: false, ultimoExterno: '2026-12-10-1230', diasSemExterno: 10, externoAtrasado: true })
  })
})

describe('config-backup.json e pasta externa permitida', () => {
  it('lê padrão quando ausente ou ilegível e grava de forma atômica', () => {
    expect(lerConfigBackup(dados)).toEqual({})
    writeFileSync(join(dados, 'config-backup.json'), '{ quebrado')
    expect(lerConfigBackup(dados)).toEqual({})
    gravarConfigBackup(dados, { pastaExterna: externa, ultimoExterno: '2026-12-20-1230' })
    expect(lerConfigBackup(dados)).toEqual({ pastaExterna: externa, ultimoExterno: '2026-12-20-1230' })
    expect(readdirSync(dados).filter((n) => n.endsWith('.tmp'))).toEqual([])
    writeFileSync(join(dados, 'config-backup.json'), '{"pastaExterna": 5, "ultimoExterno": "../x"}')
    expect(lerConfigBackup(dados)).toEqual({})
  })

  it('recusa pasta externa dentro (ou acima) das pastas do programa', () => {
    const protegidas = [dados, clientes, backups]
    expect(pastaExternaPermitida(externa, protegidas)).toBe(true)
    expect(pastaExternaPermitida(clientes, protegidas)).toBe(false)
    expect(pastaExternaPermitida(join(clientes, 'Ana'), protegidas)).toBe(false)
    expect(pastaExternaPermitida(backups, protegidas)).toBe(false)
    expect(pastaExternaPermitida(raiz, protegidas)).toBe(false) // acima de Clientes: espelho cairia dentro dela
    expect(pastaExternaPermitida('relativa', protegidas)).toBe(false)
  })
})

// ---------- agendamento ----------

/** Relógio falso: começa em `inicio` (AAAA-MM-DDTHH:MM) e só anda com `avancar`. */
class RelogioFalso implements Relogio {
  private ms: number
  private seq = 0
  timers: { id: number; em: number; fn: () => void }[] = []
  constructor(inicio: string) {
    this.ms = Date.parse(`${inicio}:00Z`)
  }
  agora(): Instante {
    const d = new Date(this.ms)
    return { data: d.toISOString().slice(0, 10), hora: d.getUTCHours(), minuto: d.getUTCMinutes(), segundo: d.getUTCSeconds() }
  }
  esperar(ms: number, fn: () => void): unknown {
    const id = ++this.seq
    this.timers.push({ id, em: this.ms + ms, fn })
    return id
  }
  cancelar(id: unknown): void {
    this.timers = this.timers.filter((t) => t.id !== id)
  }
  async avancar(minutos: number): Promise<void> {
    const fim = this.ms + minutos * 60_000
    for (;;) {
      this.timers.sort((a, b) => a.em - b.em)
      const t = this.timers[0]
      if (!t || t.em > fim) break
      this.timers.shift()
      this.ms = t.em
      t.fn()
      await Promise.resolve()
      await Promise.resolve()
    }
    this.ms = fim
  }
}

const esperarMicro = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe('agendarBackups', () => {
  it('dispara às 12h30 e de novo no dia seguinte', async () => {
    const r = new RelogioFalso('2026-12-20T09:00')
    const executar = vi.fn().mockResolvedValue(undefined)
    const a = agendarBackups(executar, r)
    await esperarMicro()
    expect(executar).not.toHaveBeenCalled()
    await r.avancar(3 * 60 + 29) // 12:29
    expect(executar).not.toHaveBeenCalled()
    await r.avancar(2) // 12:31
    expect(executar).toHaveBeenCalledTimes(1)
    await r.avancar(12 * 60) // 00:31 do dia 21
    expect(executar).toHaveBeenCalledTimes(1)
    await r.avancar(12 * 60) // 12:31 do dia 21
    expect(executar).toHaveBeenCalledTimes(2)
    a.parar()
  })

  it('ao abrir depois das 12h30 sem backup de hoje: executa uma vez (recuperação)', async () => {
    const r = new RelogioFalso('2026-12-20T15:00')
    const executar = vi.fn().mockResolvedValue(undefined)
    const a = agendarBackups(executar, r, { ultimoBackup: () => '2026-12-19-1230' })
    await esperarMicro()
    expect(executar).toHaveBeenCalledTimes(1)
    await r.avancar(60)
    expect(executar).toHaveBeenCalledTimes(1)
    a.parar()
  })

  it('ao abrir depois das 12h30 com backup de hoje: não executa até amanhã', async () => {
    const r = new RelogioFalso('2026-12-20T15:00')
    const executar = vi.fn().mockResolvedValue(undefined)
    const a = agendarBackups(executar, r, { ultimoBackup: () => '2026-12-20-1000' })
    await r.avancar(60)
    expect(executar).not.toHaveBeenCalled()
    await r.avancar(20 * 60 + 29) // 12:29 do dia 21: ainda não
    expect(executar).not.toHaveBeenCalled()
    await r.avancar(2)
    expect(executar).toHaveBeenCalledTimes(1)
    a.parar()
  })

  it('ao abrir antes das 12h30: nenhuma recuperação imediata', async () => {
    const r = new RelogioFalso('2026-12-20T08:00')
    const executar = vi.fn().mockResolvedValue(undefined)
    const a = agendarBackups(executar, r, { ultimoBackup: () => null })
    await esperarMicro()
    expect(executar).not.toHaveBeenCalled()
    a.parar()
  })

  it('parar() limpa os temporizadores', async () => {
    const r = new RelogioFalso('2026-12-20T09:00')
    const executar = vi.fn().mockResolvedValue(undefined)
    const a = agendarBackups(executar, r)
    a.parar()
    expect(r.timers).toEqual([])
    await r.avancar(48 * 60)
    expect(executar).not.toHaveBeenCalled()
  })

  it('erro no backup é entregue a aoErro e o agendamento continua', async () => {
    const r = new RelogioFalso('2026-12-20T12:00')
    const erros: unknown[] = []
    const executar = vi.fn().mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(undefined)
    const a = agendarBackups(executar, r, { aoErro: (e) => erros.push(e) })
    await r.avancar(31)
    await esperarMicro()
    expect(erros).toHaveLength(1)
    await r.avancar(24 * 60)
    expect(executar).toHaveBeenCalledTimes(2)
    a.parar()
  })

  it('erro síncrono e ultimoBackup que lança não escapam para o temporizador', async () => {
    const r = new RelogioFalso('2026-12-20T13:00')
    const erros: unknown[] = []
    const executar = vi.fn(() => { throw new Error('síncrono') })
    const a = agendarBackups(executar as unknown as () => Promise<void>, r, {
      ultimoBackup: () => { throw new Error('pasta ilegível') }, aoErro: (e) => erros.push(e)
    })
    await esperarMicro()
    expect(executar).toHaveBeenCalledTimes(1)
    expect(erros).toHaveLength(1)
    a.parar()
  })
})

describe('umaDeCadaVez', () => {
  it('pedido durante um backup em andamento recebe a mesma promessa; depois roda de novo', async () => {
    let soltar!: () => void
    const fn = vi.fn(() => new Promise<string>((res) => { soltar = () => res('feito') }))
    const unico = umaDeCadaVez(fn)
    const p1 = unico()
    const p2 = unico()
    expect(p2).toBe(p1)
    expect(fn).toHaveBeenCalledTimes(1)
    soltar()
    await expect(p1).resolves.toBe('feito')
    const p3 = unico()
    expect(fn).toHaveBeenCalledTimes(2)
    soltar()
    await p3
  })

  it('erro libera para a próxima execução', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue('ok')
    const unico = umaDeCadaVez(fn)
    await expect(unico()).rejects.toThrow('x')
    await expect(unico()).resolves.toBe('ok')
  })
})

describe('comLimite e saída com backup', () => {
  it('devolve concluido, falhou ou tempo_esgotado', async () => {
    const r = new RelogioFalso('2026-12-20T18:00')
    await expect(comLimite(Promise.resolve(1), 60_000, r)).resolves.toBe('concluido')
    await expect(comLimite(Promise.reject(new Error('x')), 60_000, r)).resolves.toBe('falhou')
    const preso = comLimite(new Promise(() => {}), 60_000, r)
    await r.avancar(1)
    await expect(preso).resolves.toBe('tempo_esgotado')
    expect(r.timers).toEqual([])
  })

  it('primeiro pedido de saída segura o fechamento, faz backup e sai; o segundo passa direto', async () => {
    const r = new RelogioFalso('2026-12-20T18:00')
    const backup = vi.fn().mockResolvedValue(undefined)
    const sair = vi.fn()
    const aoSair = criarSaidaComBackup({ backup, sair, deveFazer: () => true, relogio: r, limiteMs: 60_000 })
    const ev1 = { preventDefault: vi.fn() }
    aoSair(ev1)
    expect(ev1.preventDefault).toHaveBeenCalled()
    await esperarMicro()
    expect(backup).toHaveBeenCalledTimes(1)
    expect(sair).toHaveBeenCalledTimes(1)
    const ev2 = { preventDefault: vi.fn() }
    aoSair(ev2)
    expect(ev2.preventDefault).not.toHaveBeenCalled()
    expect(backup).toHaveBeenCalledTimes(1)
  })

  it('backup preso: sai depois de 60 s assim mesmo', async () => {
    const r = new RelogioFalso('2026-12-20T18:00')
    const sair = vi.fn()
    const aoSair = criarSaidaComBackup({ backup: () => new Promise(() => {}), sair, deveFazer: () => true, relogio: r, limiteMs: 60_000 })
    aoSair({ preventDefault: () => {} })
    await esperarMicro()
    expect(sair).not.toHaveBeenCalled()
    await r.avancar(1)
    await esperarMicro()
    expect(sair).toHaveBeenCalledTimes(1)
  })

  it('pedidos repetidos durante o backup não disparam outro backup nem saem antes da hora', async () => {
    const r = new RelogioFalso('2026-12-20T18:00')
    let soltar!: () => void
    const backup = vi.fn(() => new Promise<void>((res) => { soltar = res }))
    const sair = vi.fn()
    const aoSair = criarSaidaComBackup({ backup, sair, deveFazer: () => true, relogio: r, limiteMs: 60_000 })
    aoSair({ preventDefault: () => {} })
    const ev = { preventDefault: vi.fn() }
    aoSair(ev)
    expect(ev.preventDefault).toHaveBeenCalled()
    expect(backup).toHaveBeenCalledTimes(1)
    soltar()
    await esperarMicro()
    expect(sair).toHaveBeenCalledTimes(1)
  })

  it('banco fechado (ninguém entrou): não segura a saída', () => {
    const backup = vi.fn()
    const aoSair = criarSaidaComBackup({ backup, sair: vi.fn(), deveFazer: () => false, relogio: new RelogioFalso('2026-12-20T18:00'), limiteMs: 60_000 })
    const ev = { preventDefault: vi.fn() }
    aoSair(ev)
    expect(ev.preventDefault).not.toHaveBeenCalled()
    expect(backup).not.toHaveBeenCalled()
  })
})

describe('criarFila', () => {
  it('executa uma tarefa por vez, na ordem, mesmo se a anterior falhar', async () => {
    const { criarFila } = await import('@/main/backup')
    const fila = criarFila()
    const ordem: string[] = []
    let soltar!: () => void
    const a = fila.executar(() => new Promise<void>((res) => { ordem.push('a-inicio'); soltar = () => { ordem.push('a-fim'); res() } }))
    const b = fila.executar(async () => { ordem.push('b') ; throw new Error('b falhou') })
    const c = fila.executar(async () => { ordem.push('c') })
    await esperarMicro()
    expect(ordem).toEqual(['a-inicio'])
    soltar()
    await a
    await expect(b).rejects.toThrow('b falhou')
    await c
    expect(ordem).toEqual(['a-inicio', 'a-fim', 'b', 'c'])
  })
})

// ---------- rodada de correções 1 ----------

describe('comRetentativa (renomear no Windows)', () => {
  const erro = (code: string) => Object.assign(new Error(code), { code })
  it('EPERM duas vezes e depois funciona', async () => {
    const { comRetentativa } = await import('@/main/backup')
    let n = 0
    const dormir = vi.fn(async () => {})
    await expect(comRetentativa(() => { n++; if (n < 3) throw erro('EPERM'); return 'ok' }, dormir)).resolves.toBe('ok')
    expect(n).toBe(3)
    expect(dormir).toHaveBeenCalledTimes(2)
  })
  it('erro que não é temporário não é repetido', async () => {
    const { comRetentativa } = await import('@/main/backup')
    let n = 0
    const dormir = vi.fn(async () => {})
    await expect(comRetentativa(() => { n++; throw erro('ENOENT') }, dormir)).rejects.toThrow('ENOENT')
    expect(n).toBe(1)
    expect(dormir).not.toHaveBeenCalled()
  })
  it('desiste depois de 5 tentativas (EBUSY, EACCES também contam)', async () => {
    const { comRetentativa } = await import('@/main/backup')
    for (const code of ['EBUSY', 'EACCES']) {
      let n = 0
      const dormir = vi.fn(async () => {})
      await expect(comRetentativa(() => { n++; throw erro(code) }, dormir)).rejects.toThrow(code)
      expect(n).toBe(5)
      expect(dormir).toHaveBeenCalledTimes(4)
    }
  })
  it('renomear sempre bloqueado: backup desiste, cópias anteriores idênticas e sem .tmp', async () => {
    novoCliente('Ana')
    await executarBackup(op({ agora: '2026-12-19T12:30' }))
    const antes = fotografar(backups)
    let tentativas = 0
    const io: IoBackup = {
      renomear: () => { tentativas++; throw erro('EPERM') },
      dormir: async () => {}
    }
    const r = await executarBackup(op({ io }))
    expect(r).toMatchObject({ local: false, conferido: false })
    expect(tentativas).toBeGreaterThanOrEqual(5)
    expect(fotografar(backups)).toEqual(antes)
  })
  it('renomear bloqueado duas vezes: backup feito', async () => {
    novoCliente('Ana')
    let n = 0
    const io: IoBackup = {
      renomear: (de, para) => { n++; if (n <= 2) throw erro('EBUSY'); renameSync(de, para) },
      dormir: async () => {}
    }
    const r = await executarBackup(op({ io }))
    expect(r).toMatchObject({ local: true, conferido: true })
    expect(verificarCopia(join(backups, 'rassan-2026-12-20-1230.db'), chave)).toBe(true)
  })
})

describe('falha só no externo com cópias externas antigas podáveis', () => {
  it('pasta externa fica idêntica (nomes e bytes): a poda externa não roda', async () => {
    novoCliente('Ana')
    for (let d = 1; d <= 6; d++) await executarBackup(op({ pastaExterna: externa, agora: `2026-09-0${d}T12:30` }))
    expect(readdirSync(externa).filter((n) => n.startsWith('rassan-')).length).toBeGreaterThan(1) // há o que podar
    const antes = fotografar(externa)
    const io: IoBackup = {
      copiarArquivo: async (origem, destino) => {
        if (destino.startsWith(externa)) throw new Error('EIO')
        return copiarArquivoPadrao(origem, destino)
      }
    }
    const r = await executarBackup(op({ pastaExterna: externa, io }))
    expect(r).toMatchObject({ local: true, externo: false, externoMotivo: 'falhou' })
    expect(fotografar(externa)).toEqual(antes)
  })
})

describe('motivo do externo no resultado', () => {
  it('sem disco, desconectado, falhou ou ok', async () => {
    expect((await executarBackup(op())).externoMotivo).toBe('sem_disco')
    expect((await executarBackup(op({ pastaExterna: join(raiz, 'sumiu') }))).externoMotivo).toBe('desconectado')
    expect((await executarBackup(op({ pastaExterna: externa }))).externoMotivo).toBeNull()
  })
})

describe('estadoBackup: datas futuras, backup local atrasado e última falha', () => {
  const conjunto = (pasta: string, c: string) => {
    mkdirSync(pasta, { recursive: true })
    writeFileSync(join(pasta, `rassan-${c}.db`), 'x')
  }
  it('ignora carimbos depois de agora (relógio errado); dias nunca negativos', () => {
    conjunto(backups, '2026-12-19-1230')
    conjunto(backups, '2026-12-20-1500')
    conjunto(backups, '2027-01-05-1230')
    conjunto(externa, '2027-01-05-1230')
    const e = estadoBackup({ pastaBackups: backups, pastaExterna: externa, hoje: '2026-12-20', agora: '2026-12-20T10:00' })
    expect(e).toMatchObject({ ultimoLocal: '2026-12-19-1230', ultimoExterno: null, externoAtrasado: true, diasSemExterno: null })
    const desconectado = estadoBackup({ pastaBackups: backups, pastaExterna: join(raiz, 'x'), hoje: '2026-12-20', agora: '2026-12-20T10:00', ultimoExternoConhecido: '2027-02-01-1230' })
    expect(desconectado).toMatchObject({ ultimoExterno: null, externoAtrasado: true })
  })
  it('backup local com mais de 2 dias: atrasado; 2 dias não', () => {
    conjunto(backups, '2026-12-18-1230')
    expect(estadoBackup({ pastaBackups: backups, hoje: '2026-12-20' })).toMatchObject({ diasSemLocal: 2, localAtrasado: false })
    expect(estadoBackup({ pastaBackups: backups, hoje: '2026-12-21' })).toMatchObject({ diasSemLocal: 3, localAtrasado: true })
  })
  it('repassa a última falha do backup automático', () => {
    const f = { mensagem: 'A cópia falhou.', quando: '2026-12-20T12:30' }
    expect(estadoBackup({ pastaBackups: backups, hoje: '2026-12-20', ultimaFalha: f }).ultimaFalha).toEqual(f)
    expect(estadoBackup({ pastaBackups: backups, hoje: '2026-12-20' }).ultimaFalha).toBeNull()
  })
})

describe('restaurar: chaves', () => {
  let copia: string
  beforeEach(async () => {
    novoCliente('Ana')
    await executarBackup(op({ agora: '2026-12-19T12:30' }))
    copia = join(backups, 'rassan-2026-12-19-1230.db')
    db.close()
  })
  it('falha ao recolocar as chaves depois da troca: diz que os dados FORAM restaurados e o que fazer', async () => {
    rmSync(join(dados, NOME_CHAVES))
    const io: IoBackup = {
      copiarArquivo: async (origem, destino) => {
        if (destino.startsWith(join(dados, NOME_CHAVES))) throw new Error('EACCES')
        return copiarArquivoPadrao(origem, destino)
      }
    }
    await expect(restaurar({ copia, chavesDaCopia: join(backups, 'chaves-2026-12-19-1230.json'), raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05', io }))
      .rejects.toThrow(/dados foram restaurados.*chaves-2026-12-19-1230\.json/i)
    const d = abrirBanco(join(dados, NOME_BANCO), chave)
    expect(nomesClientes(d)).toEqual(['Ana'])
    d.close()
  })
  it('trocarChaves: chaves.json estragado é trocado pela cópia do conjunto (o estragado fica guardado antes)', async () => {
    writeFileSync(join(dados, NOME_CHAVES), '{ estragado')
    const r = await restaurar({ copia, chavesDaCopia: join(backups, 'chaves-2026-12-19-1230.json'), trocarChaves: true, raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05' })
    expect(readFileSync(join(dados, NOME_CHAVES), 'utf8')).toBe(readFileSync(join(backups, 'chaves-2026-12-19-1230.json'), 'utf8'))
    expect(readFileSync(join(r.pastaAntes, NOME_CHAVES), 'utf8')).toBe('{ estragado')
  })
})

// ---------- revisão final ----------
describe('restaurar num computador novo (sem a pasta Dados)', () => {
  it('cria a pasta Dados, restaura o banco e as chaves do conjunto', async () => {
    novoCliente('Ana')
    await executarBackup(op({ agora: '2026-12-19T12:30' }))
    db.close()
    const original = readFileSync(join(dados, NOME_CHAVES), 'utf8')
    rmSync(dados, { recursive: true })
    await restaurar({
      copia: join(backups, 'rassan-2026-12-19-1230.db'), chavesDaCopia: join(backups, 'chaves-2026-12-19-1230.json'),
      raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T15:05'
    })
    expect(readFileSync(join(dados, NOME_CHAVES), 'utf8')).toBe(original)
    const r = abrirBanco(join(dados, NOME_BANCO), chave)
    expect(nomesClientes(r)).toEqual(['Ana'])
    r.close()
  })
})

describe('espelharPdfs: versão anterior guardada', () => {
  const origem = () => join(raiz, 'Clientes')
  const destino = () => join(raiz, 'Espelho')

  it('arquivo mudado: a cópia antiga do espelho vira <nome>.anterior-AAAA-MM-DD-HHMM.pdf, nada é apagado', async () => {
    mkdirSync(join(origem(), 'Ana'), { recursive: true })
    writeFileSync(join(origem(), 'Ana', 'apolice.pdf'), '%PDF-v1')
    await espelharPdfs(origem(), destino())
    writeFileSync(join(origem(), 'Ana', 'apolice.pdf'), '%PDF-v2 maior')
    const r = await espelharPdfs(origem(), destino(), {}, () => '2026-12-20T15:05')
    expect(r).toMatchObject({ copiados: 1, falhas: 0 })
    expect(readFileSync(join(destino(), 'Ana', 'apolice.pdf'), 'utf8')).toBe('%PDF-v2 maior')
    expect(readFileSync(join(destino(), 'Ana', 'apolice.anterior-2026-12-20-1505.pdf'), 'utf8')).toBe('%PDF-v1')
    // as versões anteriores nunca são espelhadas de volta nem copiadas de novo
    const r2 = await espelharPdfs(origem(), destino(), {}, () => '2026-12-20T15:06')
    expect(r2.copiados).toBe(0)
    expect(readdirSync(join(destino(), 'Ana')).sort()).toEqual(['apolice.anterior-2026-12-20-1505.pdf', 'apolice.pdf'])
  })

  it('duas mudanças no mesmo minuto: não sobrescreve a versão anterior já guardada', async () => {
    mkdirSync(join(origem(), 'Ana'), { recursive: true })
    writeFileSync(join(origem(), 'Ana', 'a.pdf'), '%PDF-1')
    await espelharPdfs(origem(), destino())
    writeFileSync(join(origem(), 'Ana', 'a.pdf'), '%PDF-22')
    await espelharPdfs(origem(), destino(), {}, () => '2026-12-20T15:05')
    writeFileSync(join(origem(), 'Ana', 'a.pdf'), '%PDF-333')
    await espelharPdfs(origem(), destino(), {}, () => '2026-12-20T15:05')
    const nomes = readdirSync(join(destino(), 'Ana')).sort()
    expect(nomes).toEqual(['a.anterior-2026-12-20-1505-2.pdf', 'a.anterior-2026-12-20-1505.pdf', 'a.pdf'])
    expect(readFileSync(join(destino(), 'Ana', 'a.anterior-2026-12-20-1505.pdf'), 'utf8')).toBe('%PDF-1')
    expect(readFileSync(join(destino(), 'Ana', 'a.anterior-2026-12-20-1505-2.pdf'), 'utf8')).toBe('%PDF-22')
    expect(readFileSync(join(destino(), 'Ana', 'a.pdf'), 'utf8')).toBe('%PDF-333')
  })

  it('falha ao copiar o novo: a versão antiga continua no nome original', async () => {
    mkdirSync(join(origem(), 'Ana'), { recursive: true })
    writeFileSync(join(origem(), 'Ana', 'a.pdf'), '%PDF-1')
    await espelharPdfs(origem(), destino())
    writeFileSync(join(origem(), 'Ana', 'a.pdf'), '%PDF-22')
    const r = await espelharPdfs(origem(), destino(), { copiarArquivo: async () => { throw new Error('EIO') } }, () => '2026-12-20T15:05')
    expect(r.falhas).toBe(1)
    expect(readdirSync(join(destino(), 'Ana'))).toEqual(['a.pdf'])
    expect(readFileSync(join(destino(), 'Ana', 'a.pdf'), 'utf8')).toBe('%PDF-1')
  })

  it('arquivos .anterior-… na origem não atrapalham e a poda do backup não os toca', async () => {
    mkdirSync(join(backups, 'Clientes', 'Ana'), { recursive: true })
    writeFileSync(join(backups, 'Clientes', 'Ana', 'a.anterior-2026-01-01-0000.pdf'), 'velho')
    await executarBackup(op())
    await executarBackup(op({ agora: '2027-06-01T12:30' }))
    expect(readFileSync(join(backups, 'Clientes', 'Ana', 'a.anterior-2026-01-01-0000.pdf'), 'utf8')).toBe('velho')
  })
})

describe('saída com backup: aviso visível (S3)', () => {
  it('aoComecar é chamado uma vez quando o backup começa, antes de terminar; não quando ninguém entrou', async () => {
    const r = new RelogioFalso('2026-12-20T18:00')
    const eventos: string[] = []
    let soltar!: () => void
    const aoSair = criarSaidaComBackup({
      backup: () => new Promise<void>((res) => { eventos.push('backup'); soltar = res }),
      sair: () => eventos.push('sair'), deveFazer: () => true, relogio: r, limiteMs: 60_000,
      aoComecar: () => eventos.push('aviso'), aoTerminar: (d) => eventos.push(`fim:${d}`)
    })
    aoSair({ preventDefault: () => {} })
    aoSair({ preventDefault: () => {} })
    expect(eventos).toEqual(['aviso', 'backup'])
    soltar()
    await esperarMicro()
    expect(eventos).toEqual(['aviso', 'backup', 'fim:concluido', 'sair'])
    const nada = vi.fn()
    criarSaidaComBackup({ backup: vi.fn(), sair: vi.fn(), deveFazer: () => false, relogio: r, limiteMs: 60_000, aoComecar: nada })({ preventDefault: () => {} })
    expect(nada).not.toHaveBeenCalled()
  })

  it('aoComecar que lança não impede o backup nem a saída', async () => {
    const r = new RelogioFalso('2026-12-20T18:00')
    const backup = vi.fn().mockResolvedValue(undefined)
    const sair = vi.fn()
    criarSaidaComBackup({ backup, sair, deveFazer: () => true, relogio: r, limiteMs: 60_000, aoComecar: () => { throw new Error('x') } })({ preventDefault: () => {} })
    await esperarMicro()
    expect(backup).toHaveBeenCalledTimes(1)
    expect(sair).toHaveBeenCalledTimes(1)
  })
})
