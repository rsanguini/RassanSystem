// @vitest-environment node
/**
 * Simulação automatizada do "Passo 5" (portão manual) em pastas temporárias, com banco criptografado real,
 * clientes e PDFs reais. NÃO substitui o teste no Windows (docs/verificacao-backup.md).
 */
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anexarPdf, caminhoDoDocumento } from '@/main/arquivos'
import { abrirBanco, BancoIlegivel, migrar, type Db } from '@/main/banco'
import { copiarArquivoPadrao, executarBackup, listarBackups, resolverBackup, restaurar, type IoBackup } from '@/main/backup'
import { NOME_BANCO, NOME_CHAVES } from '@/main/config'
import { criarCliente } from '@/main/repos/clientes'
import { criarContrato } from '@/main/repos/contratos'
import { listarDocumentos } from '@/main/repos/documentos'

const hash = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex')
function fotografar(pasta: string): Record<string, string> {
  const r: Record<string, string> = {}
  const andar = (p: string) => {
    for (const n of readdirSync(p, { withFileTypes: true })) {
      const c = join(p, n.name)
      if (n.isDirectory()) andar(c)
      else r[relative(pasta, c)] = hash(c)
    }
  }
  if (existsSync(pasta)) andar(pasta)
  return r
}

let raiz: string, dados: string, clientes: string, backups: string, externa: string, origens: string
let chave: Buffer
let db: Db
const vivo = () => join(dados, NOME_BANCO)

beforeEach(async () => {
  raiz = mkdtempSync(join(tmpdir(), 'rassan-e2e-'))
  dados = join(raiz, 'Dados')
  clientes = join(raiz, 'Clientes')
  backups = join(raiz, 'Backups')
  externa = join(raiz, 'PenDrive')
  origens = join(raiz, 'Downloads')
  for (const p of [dados, externa, origens]) mkdirSync(p)
  chave = randomBytes(32)
  db = abrirBanco(vivo(), chave, { criar: true })
  migrar(db)
  writeFileSync(join(dados, NOME_CHAVES), '{"versao":1,"exemplo":true}')
  // dados de exemplo: dois clientes (um com acento e caracteres proibidos), contrato e dois PDFs
  const ana = criarCliente(db, { tipo: 'pessoa', nome: 'Ana Conceição', telefone: '11 98888-7777' }, '2026-12-20').id
  const bob = criarCliente(db, { tipo: 'empresa', nome: 'Bob: Peças * Ltda.', telefone: '11 3333-4444' }, '2026-12-20').id
  const contrato = criarContrato(db, { clienteId: ana, produto: 'automovel', seguradora: 'Porto', inicio: '2026-12-01', fim: '2027-12-01' }, '2026-12-20').id
  for (const [cliente, nome, extra] of [[ana, 'apolice.pdf', { contratoId: contrato }], [bob, 'cotacao.pdf', {}]] as const) {
    const origem = join(origens, nome)
    writeFileSync(origem, Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(5000)]))
    await anexarPdf(db, clientes, { clienteId: cliente, origem, tipo: 'apolice', data: '2026-12-20', seguradora: 'Porto', ...extra })
  }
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
  db, chaveMestra: chave, raizDados: dados, raizClientes: clientes, pastaBackups: backups, pastaExterna: externa,
  agora: '2026-12-20T12:30', ...o
})

describe('ponta a ponta', () => {
  it('backup → apagar o banco → restaurar → clientes, caminhos dos PDFs e espelho intactos', async () => {
    const nomesAntes = db.prepare('SELECT nome FROM clientes ORDER BY id').pluck().all()
    const docsAntes = [1, 2].flatMap((id) => listarDocumentos(db, id))
    expect(docsAntes).toHaveLength(2)
    const r = await executarBackup(op())
    expect(r).toMatchObject({ local: true, externo: true, conferido: true, falhasPdf: 0 })

    db.close()
    rmSync(vivo()) // perda do banco
    expect(() => abrirBanco(vivo(), chave)).toThrow(BancoIlegivel) // o programa mostraria "Restaure um backup"

    const [item] = listarBackups({ pastaBackups: backups, pastaExterna: externa })
    expect(item.id).toBe('local:2026-12-20-1230')
    const alvo = resolverBackup(item.id, { pastaBackups: backups, pastaExterna: externa })
    await restaurar({ copia: alvo.copia, chavesDaCopia: alvo.chaves, raizDados: dados, pastaBackups: backups, chaveMestra: chave, agora: '2026-12-20T14:00' })

    db = abrirBanco(vivo(), chave)
    expect(db.prepare('SELECT nome FROM clientes ORDER BY id').pluck().all()).toEqual(nomesAntes)
    const docsDepois = [1, 2].flatMap((id) => listarDocumentos(db, id))
    expect(docsDepois).toEqual(docsAntes)
    for (const d of docsDepois) {
      const original = caminhoDoDocumento(clientes, d.caminhoRelativo)
      expect(existsSync(original)).toBe(true)
      for (const espelho of [join(backups, 'Clientes'), join(externa, 'Clientes')]) {
        expect(hash(caminhoDoDocumento(espelho, d.caminhoRelativo))).toBe(hash(original))
      }
    }
  })

  it('disco externo some no meio da cópia: cópias anteriores idênticas, sem .tmp, backup local ok', async () => {
    await executarBackup(op({ agora: '2026-12-19T12:30' }))
    const localAntes = fotografar(backups)
    const externoAntes = fotografar(externa)
    // novo PDF para forçar cópia no espelho também
    const origem = join(origens, 'novo.pdf')
    writeFileSync(origem, Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(3000)]))
    await anexarPdf(db, clientes, { clienteId: 1, origem, tipo: 'boleto', data: '2026-12-20', seguradora: 'Porto' })
    let chamadas = 0
    const io: IoBackup = {
      copiarArquivo: async (o, d) => {
        if (d.startsWith(externa)) {
          chamadas++
          writeFileSync(d, readFileSync(o).subarray(0, 100)) // metade gravada
          throw new Error('EIO: dispositivo removido')
        }
        return copiarArquivoPadrao(o, d)
      }
    }
    const r = await executarBackup(op({ io }))
    expect(chamadas).toBeGreaterThan(0)
    expect(r).toMatchObject({ local: true, externo: false, conferido: true })
    expect(fotografar(externa)).toEqual(externoAntes)
    const localDepois = fotografar(backups)
    for (const [arq, h] of Object.entries(localAntes)) expect(localDepois[arq]).toBe(h)
    expect(Object.keys(localDepois)).toContain('rassan-2026-12-20-1230.db')
    expect(Object.keys(localDepois).filter((n) => n.endsWith('.tmp'))).toEqual([])
  })

  it('cópia do banco truncada: conferido:false e nada é podado (nem no local nem no externo)', async () => {
    for (let d = 1; d <= 9; d++) await executarBackup(op({ agora: `2026-08-0${d}T12:30` }))
    const localAntes = fotografar(backups)
    const externoAntes = fotografar(externa)
    const io: IoBackup = {
      copiarBanco: (banco, destino) => {
        banco.prepare('VACUUM INTO ?').run(destino)
        truncateSync(destino, 4096)
      }
    }
    const r = await executarBackup(op({ io }))
    expect(r).toMatchObject({ local: false, externo: false, conferido: false })
    expect(fotografar(backups)).toEqual(localAntes)
    expect(fotografar(externa)).toEqual(externoAntes)
  })
})
