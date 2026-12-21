// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anexarPdf, caminhoDoDocumento, pastaDoCliente, ValidacaoPdf } from '@/main/arquivos'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { atualizarCliente, criarCliente } from '@/main/repos/clientes'
import { criarContrato } from '@/main/repos/contratos'
import { listarDocumentos } from '@/main/repos/documentos'

let pasta: string
let raiz: string
let origens: string
let db: Db
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-arq-'))
  raiz = join(pasta, 'Clientes')
  origens = join(pasta, 'origem')
  mkdirSync(origens)
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const novo = (nome: string) => criarCliente(db, { tipo: 'pessoa', nome, telefone: '11 98888-7777' }, HOJE).id
const pdf = (nome: string, conteudo = 'corpo') => {
  const c = join(origens, nome)
  writeFileSync(c, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(conteudo)]))
  return c
}
const hash = (c: string) => createHash('sha256').update(readFileSync(c)).digest('hex')
const dados = (clienteId: number, origem: string, extra = {}) => ({
  clienteId, origem, tipo: 'apolice' as const, data: '2026-01-09', seguradora: 'Porto Seguro', ...extra
})
const dentro = (caminho: string) => {
  const r = relative(resolve(raiz), resolve(caminho))
  return r !== '' && r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r)
}

describe('pastaDoCliente', () => {
  it('cliente "Maria/Silva: " gera pasta válida dentro da raiz', () => {
    const id = novo('Maria/Silva: ')
    const p = pastaDoCliente(db, raiz, id)
    expect(existsSync(p)).toBe(true)
    expect(p).toBe(join(raiz, 'Maria Silva'))
  })

  it('dois clientes "Maria Silva" ficam em pastas diferentes e estáveis após renomear', () => {
    const a = novo('Maria Silva')
    const b = novo('Maria Silva')
    const pa = pastaDoCliente(db, raiz, a)
    const pb = pastaDoCliente(db, raiz, b)
    expect(pa).toBe(join(raiz, 'Maria Silva'))
    expect(pb).toBe(join(raiz, 'Maria Silva (2)'))
    atualizarCliente(db, a, { tipo: 'pessoa', nome: 'Maria Souza', telefone: '11 98888-7771' }, HOJE)
    expect(pastaDoCliente(db, raiz, a)).toBe(pa)
    expect(pastaDoCliente(db, raiz, b)).toBe(pb)
    const c = novo('maria silva')
    expect(pastaDoCliente(db, raiz, c)).toBe(join(raiz, 'maria silva (3)'))
  })

  it('pasta já existente no disco que não é de ninguém não é reaproveitada', () => {
    mkdirSync(join(raiz, 'Ana'), { recursive: true })
    expect(pastaDoCliente(db, raiz, novo('Ana'))).toBe(join(raiz, 'Ana (2)'))
  })

  it('nomes reservados do Windows e muito longos geram pasta usável', () => {
    const p = pastaDoCliente(db, raiz, novo('CON'))
    expect(p).not.toBe(join(raiz, 'CON'))
    expect(existsSync(p)).toBe(true)
    const longa = pastaDoCliente(db, raiz, novo('Z'.repeat(400)))
    expect(existsSync(longa)).toBe(true)
    expect(longa.length - raiz.length).toBeLessThan(90)
  })

  it('nomes hostis ficam dentro da raiz', () => {
    for (const nome of ['..\\..\\x', '../x', '..', '.', 'C:\\Windows', '/etc/passwd']) {
      const p = pastaDoCliente(db, raiz, novo(nome))
      expect(dentro(p), nome).toBe(true)
      expect(existsSync(p)).toBe(true)
    }
    expect(existsSync(join(pasta, 'x'))).toBe(false)
  })

  it('recusa pasta_relativa adulterada no banco', () => {
    const id = novo('Ana')
    db.prepare('UPDATE clientes SET pasta_relativa = ? WHERE id = ?').run('../fora', id)
    expect(() => pastaDoCliente(db, raiz, id)).toThrow()
  })
})

describe('anexarPdf', () => {
  it('copia sem mover, grava caminho relativo com "/" e conteúdo igual', async () => {
    const id = novo('Maria Silva')
    const origem = pdf('a.pdf', 'conteudo-a')
    const antes = hash(origem)
    const d = await anexarPdf(db, raiz, dados(id, origem))
    expect(existsSync(origem)).toBe(true)
    expect(hash(origem)).toBe(antes)
    expect(d.caminhoRelativo).toBe('Maria Silva/Geral/2026-01-09_Apolice_PortoSeguro.pdf')
    expect(isAbsolute(d.caminhoRelativo)).toBe(false)
    expect(d.caminhoRelativo).not.toContain('\\')
    expect(hash(caminhoDoDocumento(raiz, d.caminhoRelativo))).toBe(antes)
    expect(d.nomeOriginal).toBe('a.pdf')
    expect(listarDocumentos(db, id)).toHaveLength(1)
  })

  it('usa a subpasta do produto: placa no automóvel, operadora na saúde, só o produto nos demais', async () => {
    const id = novo('Maria')
    const auto = criarContrato(db, {
      clienteId: id, produto: 'automovel', seguradora: 'Porto', fim: '2027-03-01', camposProduto: { placa: 'ABC-1D23' }
    }, HOJE)
    const saude = criarContrato(db, {
      clienteId: id, produto: 'convenios_saude', seguradora: 'Amil', fim: '2027-03-01',
      camposProduto: { operadora: 'Amil', aniversario: '2027-06-01' }
    }, HOJE)
    const cel = criarContrato(db, { clienteId: id, produto: 'celular', seguradora: 'Porto', fim: '2027-03-01' }, HOJE)
    const a = await anexarPdf(db, raiz, dados(id, pdf('1.pdf'), { contratoId: auto.id }))
    const s = await anexarPdf(db, raiz, dados(id, pdf('2.pdf'), { contratoId: saude.id }))
    const c = await anexarPdf(db, raiz, dados(id, pdf('3.pdf'), { contratoId: cel.id }))
    const q = await anexarPdf(db, raiz, dados(id, pdf('4.pdf'), { tipo: 'cotacao' }))
    expect(a.caminhoRelativo.split('/')[1]).toBe('Automóvel - ABC1D23')
    expect(s.caminhoRelativo.split('/')[1]).toBe('Convênios médicos e saúde - Amil')
    expect(c.caminhoRelativo.split('/')[1]).toBe('Celular')
    expect(q.caminhoRelativo).toBe('Maria/Cotações/2026-01-09_Cotacao_PortoSeguro.pdf')
  })

  it('contrato de outro cliente é recusado', async () => {
    const a = novo('A')
    const b = novo('B')
    const ct = criarContrato(db, { clienteId: b, produto: 'celular', seguradora: 'X', fim: '2027-03-01' }, HOJE)
    await expect(anexarPdf(db, raiz, dados(a, pdf('x.pdf'), { contratoId: ct.id }))).rejects.toThrow(ValidacaoPdf)
  })

  it('dois PDFs com o mesmo nome viram .pdf e (2).pdf sem sobrescrever', async () => {
    const id = novo('Maria')
    const d1 = await anexarPdf(db, raiz, dados(id, pdf('um.pdf', 'PRIMEIRO')))
    const d2 = await anexarPdf(db, raiz, dados(id, pdf('dois.pdf', 'SEGUNDO')))
    const d3 = await anexarPdf(db, raiz, dados(id, pdf('tres.pdf', 'TERCEIRO')))
    expect(d1.caminhoRelativo).toBe('Maria/Geral/2026-01-09_Apolice_PortoSeguro.pdf')
    expect(d2.caminhoRelativo).toBe('Maria/Geral/2026-01-09_Apolice_PortoSeguro (2).pdf')
    expect(d3.caminhoRelativo).toBe('Maria/Geral/2026-01-09_Apolice_PortoSeguro (3).pdf')
    expect(readFileSync(caminhoDoDocumento(raiz, d1.caminhoRelativo), 'latin1')).toContain('PRIMEIRO')
    expect(readFileSync(caminhoDoDocumento(raiz, d2.caminhoRelativo), 'latin1')).toContain('SEGUNDO')
  })

  it('arquivo que já está na pasta mas não no banco também não é sobrescrito (caixa diferente)', async () => {
    const id = novo('Maria')
    pastaDoCliente(db, raiz, id)
    const dir = join(raiz, 'Maria', 'Geral')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '2026-01-09_apolice_portoseguro.PDF'), 'ANTIGO')
    const d = await anexarPdf(db, raiz, dados(id, pdf('n.pdf')))
    expect(d.caminhoRelativo).toBe('Maria/Geral/2026-01-09_Apolice_PortoSeguro (2).pdf')
    expect(readFileSync(join(dir, '2026-01-09_apolice_portoseguro.PDF'), 'utf8')).toBe('ANTIGO')
  })

  it('duas chamadas simultâneas com o mesmo nome produzem dois arquivos distintos', async () => {
    const id = novo('Maria')
    const [a, b] = await Promise.all([
      anexarPdf(db, raiz, dados(id, pdf('a.pdf', 'AAAA'))),
      anexarPdf(db, raiz, dados(id, pdf('b.pdf', 'BBBB')))
    ])
    expect(a.caminhoRelativo).not.toBe(b.caminhoRelativo)
    const conteudos = [a, b].map((d) => readFileSync(caminhoDoDocumento(raiz, d.caminhoRelativo), 'latin1'))
    expect(conteudos.some((c) => c.includes('AAAA'))).toBe(true)
    expect(conteudos.some((c) => c.includes('BBBB'))).toBe(true)
    expect(readdirSync(join(raiz, 'Maria', 'Geral'))).toHaveLength(2)
  })

  it('recusa o que não é PDF: extensão errada, texto renomeado, vazio, pasta', async () => {
    const id = novo('Maria')
    const txt = join(origens, 'a.txt')
    writeFileSync(txt, '%PDF-1.4 corpo')
    const falso = join(origens, 'falso.pdf')
    writeFileSync(falso, 'isto é texto')
    const vazio = join(origens, 'vazio.pdf')
    writeFileSync(vazio, '')
    const dir = join(origens, 'pasta.pdf')
    mkdirSync(dir)
    for (const o of [txt, falso, vazio, dir, join(origens, 'naoexiste.pdf')]) {
      await expect(anexarPdf(db, raiz, dados(id, o))).rejects.toThrow(ValidacaoPdf)
    }
    await expect(anexarPdf(db, raiz, dados(id, falso))).rejects.toThrow('O arquivo não é um PDF.')
    expect(listarDocumentos(db, id)).toHaveLength(0)
    expect(existsSync(join(raiz, 'Maria', 'Geral'))).toBe(false)
    expect(existsSync(falso)).toBe(true)
  })

  it('aceita extensão .PDF em maiúsculas; recusa links (para arquivo ou pasta), pasta e arquivo vazio', async () => {
    const id = novo('Maria')
    const maiusc = join(origens, 'X.PDF')
    renameSync(pdf('x.pdf'), maiusc)
    await anexarPdf(db, raiz, dados(id, maiusc))
    const ln = join(origens, 'ln.pdf')
    const lnDir = join(origens, 'lnd.pdf')
    mkdirSync(join(origens, 'alvo'))
    symlinkSync(pdf('real.pdf'), ln)
    symlinkSync(join(origens, 'alvo'), lnDir)
    await expect(anexarPdf(db, raiz, dados(id, ln))).rejects.toThrow(ValidacaoPdf)
    await expect(anexarPdf(db, raiz, dados(id, lnDir))).rejects.toThrow(ValidacaoPdf)
    const dir = join(origens, 'dir.pdf')
    mkdirSync(dir)
    const vazio = join(origens, 'v.pdf')
    writeFileSync(vazio, '')
    await expect(anexarPdf(db, raiz, dados(id, dir))).rejects.toThrow(ValidacaoPdf)
    await expect(anexarPdf(db, raiz, dados(id, vazio))).rejects.toThrow(ValidacaoPdf)
    expect(listarDocumentos(db, id)).toHaveLength(1)
  })

  it('seguradora enorme com acentos e símbolos: salva e o caminho cabe no limite do Windows', async () => {
    const id = novo('N'.repeat(300))
    const ct = criarContrato(db, {
      clienteId: id, produto: 'convenios_saude', seguradora: 'X', fim: '2027-03-01',
      camposProduto: { operadora: 'Ó'.repeat(200), aniversario: '2027-06-01' }
    }, HOJE)
    const longa = 'Seguradora Ção/Ñandú: *?"<>| '.repeat(15)
    expect(longa.length).toBeGreaterThan(300)
    const d = await anexarPdf(db, raiz, dados(id, pdf('l.pdf'), { seguradora: longa, contratoId: ct.id, tipo: 'proposta' }))
    expect(existsSync(caminhoDoDocumento(raiz, d.caminhoRelativo))).toBe(true)
    const nome = d.caminhoRelativo.split('/').pop()!
    expect(nome.length).toBeLessThanOrEqual(255)
    expect(('C:\\Rassan\\Clientes\\' + d.caminhoRelativo.replaceAll('/', '\\')).length).toBeLessThanOrEqual(259)
    // repetido: sufixos (2), (3) continuam dentro do orçamento
    const d2 = await anexarPdf(db, raiz, dados(id, pdf('m.pdf'), { seguradora: longa, contratoId: ct.id, tipo: 'proposta' }))
    expect(('C:\\Rassan\\Clientes\\' + d2.caminhoRelativo.replaceAll('/', '\\')).length).toBeLessThanOrEqual(259)
  })

  it('valida tipo, data e cliente em pt-BR', async () => {
    const id = novo('Maria')
    const o = pdf('v.pdf')
    await expect(anexarPdf(db, raiz, dados(id, o, { data: '2026-02-30' }))).rejects.toThrow('Informe uma data válida.')
    await expect(anexarPdf(db, raiz, dados(id, o, { tipo: 'xyz' }))).rejects.toThrow('Escolha o tipo do documento.')
    await expect(anexarPdf(db, raiz, dados(9999, o))).rejects.toThrow('Cliente não encontrado.')
  })

  it('falha ao gravar no banco desfaz a cópia', async () => {
    const id = novo('Maria')
    db.exec(`CREATE TRIGGER falha BEFORE INSERT ON documentos BEGIN SELECT RAISE(ABORT, 'falhou'); END`)
    const origem = pdf('r.pdf')
    await expect(anexarPdf(db, raiz, dados(id, origem))).rejects.toThrow()
    expect(readdirSync(join(raiz, 'Maria', 'Geral'))).toEqual([])
    expect(existsSync(origem)).toBe(true)
  })

  it('caminhoDoDocumento recusa caminhos que saem da raiz', () => {
    expect(() => caminhoDoDocumento(raiz, '../x.pdf')).toThrow()
    expect(() => caminhoDoDocumento(raiz, 'a/../../x.pdf')).toThrow()
    expect(() => caminhoDoDocumento(raiz, 'C:/Windows/x.pdf')).toThrow()
    expect(() => caminhoDoDocumento(raiz, '/etc/x.pdf')).toThrow()
  })

  it('erro ao criar o destino (arquivo que não é nosso) não apaga esse arquivo e o erro aparece', async () => {
    const id = novo('Maria')
    const alvoDir = join(raiz, 'Maria', 'Geral')
    const antigo = join(alvoDir, '2026-01-09_Apolice_PortoSeguro.pdf')
    const erroEperm = Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
    await expect(
      anexarPdf(db, raiz, dados(id, pdf('n.pdf')), {
        // simula outro processo que cria o arquivo no meio tempo e o deixa bloqueado para nós
        abrir: async (alvo) => {
          mkdirSync(alvoDir, { recursive: true })
          writeFileSync(alvo, 'ANTIGO')
          throw erroEperm
        }
      })
    ).rejects.toBe(erroEperm)
    expect(readFileSync(antigo, 'utf8')).toBe('ANTIGO')
    expect(listarDocumentos(db, id)).toHaveLength(0)
  })

  it('cópia parcial criada por esta chamada (tamanho diferente ou falha no meio) é removida', async () => {
    const id = novo('Maria')
    const dirG = join(raiz, 'Maria', 'Geral')
    await expect(
      anexarPdf(db, raiz, dados(id, pdf('p.pdf', 'conteudo-longo-aqui')), {
        copiar: async (_origem, fh) => {
          await fh.write('%PDF')
        }
      })
    ).rejects.toThrow('A cópia do PDF não ficou igual ao original.')
    expect(readdirSync(dirG)).toEqual([])
    await expect(
      anexarPdf(db, raiz, dados(id, pdf('q.pdf')), {
        copiar: async (_origem, fh) => {
          await fh.write('%PDF')
          throw new Error('disco cheio')
        }
      })
    ).rejects.toThrow('disco cheio')
    expect(readdirSync(dirG)).toEqual([])
    expect(listarDocumentos(db, id)).toHaveLength(0)
  })
})
