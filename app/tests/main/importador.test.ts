// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { analisarPastas, criarSessaoImportacao, executarImportacao } from '@/main/importador'
import { buscarClientes, criarCliente } from '@/main/repos/clientes'
import { listarDocumentos } from '@/main/repos/documentos'
import { moverParaLixeira } from '@/main/repos/lixeira'
import { nomeNormalizado } from '@/shared/dominio'

let pasta: string
let orc: string
let bol: string
let raiz: string
let db: Db
const HOJE = '2026-12-20'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-imp-'))
  orc = join(pasta, 'Orçamentos')
  bol = join(pasta, 'Boletos')
  raiz = join(pasta, 'Clientes')
  mkdirSync(orc)
  mkdirSync(bol)
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const pdf = (dir: string, cliente: string, nome: string, corpo = nome) => {
  mkdirSync(join(dir, cliente), { recursive: true })
  const c = join(dir, cliente, nome)
  writeFileSync(c, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(corpo)]))
  return c
}
const hashDe = (c: string) => createHash('sha256').update(readFileSync(c)).digest('hex')
/** Hash + tamanho + mtime de todos os arquivos de uma árvore, para provar que os originais não mudaram. */
function retrato(dir: string): Record<string, string> {
  const r: Record<string, string> = {}
  const andar = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const c = join(d, e.name)
      if (e.isDirectory()) andar(c)
      else r[c] = `${hashDe(c)}|${statSync(c).size}|${statSync(c).mtimeMs}`
    }
  }
  andar(dir)
  return r
}
const clientes = () => buscarClientes(db, {}, HOJE)

describe('nomeNormalizado', () => {
  it('ignora acento, caixa e espaços repetidos', () => {
    expect(nomeNormalizado('  José   da  SILVA ')).toBe('jose da silva')
    expect(nomeNormalizado('Jose da Silva')).toBe('jose da silva')
  })
})

describe('analisarPastas', () => {
  it('junta Orçamentos e Boletos pelo nome (Maria Silva / maria silva) e marca os tipos', () => {
    pdf(orc, 'Maria Silva', 'auto.pdf')
    pdf(bol, 'maria silva', 'boleto1.pdf')
    const p = analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })
    expect(p.clientes).toHaveLength(1)
    expect(p.clientes[0].nome).toBe('Maria Silva') // grafia de Orçamentos
    expect(p.clientes[0].pdfs.map((x) => x.tipo).sort()).toEqual(['boleto', 'cotacao'])
    expect(p.ignorados).toEqual([])
  })

  it('junta sem diferenciar acento (José / Jose) e usa a grafia da primeira pasta em que aparece', () => {
    pdf(orc, 'Jose Souza', 'a.pdf')
    pdf(bol, 'José Souza', 'b.pdf')
    const p = analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })
    expect(p.clientes).toHaveLength(1)
    expect(p.clientes[0].nome).toBe('Jose Souza')
    const q = analisarPastas({ pastaOrcamentos: bol, pastaBoletos: orc })
    expect(q.clientes[0].nome).toBe('José Souza')
  })

  it('cliente só com boleto também entra; PDFs em subpastas são encontrados', () => {
    pdf(bol, 'Ana', '2026/mar/b.pdf'.replace(/\//g, '_'))
    mkdirSync(join(orc, 'Bia', '2025', 'auto'), { recursive: true })
    writeFileSync(join(orc, 'Bia', '2025', 'auto', 'x.pdf'), '%PDF-1.4\nx')
    const p = analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })
    expect(p.clientes.map((c) => c.nome).sort()).toEqual(['Ana', 'Bia'])
    expect(p.clientes.find((c) => c.nome === 'Bia')!.pdfs).toHaveLength(1)
  })

  it('arquivos que não são PDF e PDFs soltos na raiz vão para ignorados', () => {
    pdf(orc, 'Maria', 'ok.pdf')
    writeFileSync(join(orc, 'Maria', 'foto.jpg'), 'jpg')
    writeFileSync(join(orc, 'Maria', 'notas.txt'), 'txt')
    writeFileSync(join(orc, 'solto.pdf'), '%PDF-1.4\n')
    const p = analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })
    expect(p.clientes[0].pdfs).toHaveLength(1)
    expect(p.ignorados).toContain(join(orc, 'Maria', 'foto.jpg'))
    expect(p.ignorados).toContain(join(orc, 'Maria', 'notas.txt'))
    expect(p.ignorados).toContain(join(orc, 'solto.pdf'))
  })

  it('pula atalhos (symlink) e os lista em ignorados', () => {
    const real = pdf(pasta, 'fora', 'segredo.pdf')
    pdf(orc, 'Maria', 'ok.pdf')
    symlinkSync(real, join(orc, 'Maria', 'atalho.pdf'))
    symlinkSync(join(pasta, 'fora'), join(orc, 'PastaAtalho'))
    const p = analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })
    expect(p.clientes).toHaveLength(1)
    expect(p.clientes[0].pdfs).toHaveLength(1)
    expect(p.ignorados).toContain(join(orc, 'Maria', 'atalho.pdf'))
    expect(p.ignorados).toContain(join(orc, 'PastaAtalho'))
  })

  it('limita a profundidade e lista o que ficou de fora', () => {
    let d = join(orc, 'Maria')
    for (let i = 0; i < 12; i++) d = join(d, `n${i}`)
    mkdirSync(d, { recursive: true })
    writeFileSync(join(d, 'fundo.pdf'), '%PDF-1.4\n')
    const p = analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })
    expect(p.clientes[0].pdfs).toHaveLength(0)
    expect(p.ignorados.length).toBeGreaterThan(0)
  })

  it('pasta inexistente não derruba: vira ignorado', () => {
    pdf(orc, 'Maria', 'a.pdf')
    const p = analisarPastas({ pastaOrcamentos: orc, pastaBoletos: join(pasta, 'naoexiste') })
    expect(p.clientes).toHaveLength(1)
    expect(p.ignorados).toContain(join(pasta, 'naoexiste'))
  })

  it('não altera nada nas pastas (análise só lê)', () => {
    pdf(orc, 'Maria', 'a.pdf')
    pdf(bol, 'Maria', 'b.pdf')
    const antes = retrato(pasta)
    analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })
    expect(retrato(pasta)).toEqual(antes)
  })
})

describe('executarImportacao', () => {
  const plano = () => analisarPastas({ pastaOrcamentos: orc, pastaBoletos: bol })

  it('cria o cliente (contato provisório), copia os PDFs com o tipo certo e a data do arquivo', async () => {
    const o = pdf(orc, 'Maria Silva', 'auto.pdf')
    pdf(bol, 'maria silva', 'boleto.pdf')
    const data = new Date(2024, 2, 5, 12, 0, 0)
    utimesSync(o, data, data)
    const r = await executarImportacao(db, raiz, plano())
    expect(r).toMatchObject({ clientes: 1, pdfs: 2, falhas: [] })
    const [c] = clientes()
    expect(c.nome).toBe('Maria Silva')
    expect(c.telefone).toBe('Não informado')
    const docs = listarDocumentos(db, c.id)
    expect(docs.map((d) => d.tipo).sort()).toEqual(['boleto', 'cotacao'])
    expect(docs.find((d) => d.tipo === 'cotacao')!.data).toBe('2024-03-05')
    for (const d of docs) expect(existsSync(join(raiz, ...d.caminhoRelativo.split('/')))).toBe(true)
  })

  it('os originais ficam intactos (mesmo hash, tamanho e data) e não aparece arquivo novo neles', async () => {
    pdf(orc, 'Maria Silva', 'auto.pdf', 'conteudo A')
    pdf(bol, 'Maria Silva', 'boleto.pdf', 'conteudo B')
    writeFileSync(join(orc, 'Maria Silva', 'x.txt'), 'x')
    const antes = { ...retrato(orc), ...retrato(bol) }
    await executarImportacao(db, raiz, plano())
    // mesmos arquivos, mesmos hashes, tamanhos e datas: nada novo, nada movido, nada alterado
    expect({ ...retrato(orc), ...retrato(bol) }).toEqual(antes)
  })

  it('rodar duas vezes não duplica clientes nem PDFs', async () => {
    pdf(orc, 'Maria Silva', 'auto.pdf')
    pdf(bol, 'maria silva', 'boleto.pdf')
    await executarImportacao(db, raiz, plano())
    const r2 = await executarImportacao(db, raiz, plano())
    expect(r2).toMatchObject({ clientes: 0, pdfs: 0, falhas: [] })
    expect(clientes()).toHaveLength(1)
    expect(listarDocumentos(db, clientes()[0].id)).toHaveLength(2)
    const arquivos = readdirSync(join(raiz, readdirSync(raiz)[0]), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    expect(arquivos).toHaveLength(2)
  })

  it('cliente que já existe (acento/caixa diferentes): não cria outro e anexa só os PDFs novos', async () => {
    const existente = criarCliente(db, { tipo: 'pessoa', nome: 'José Souza', telefone: '11 98888-7777' }, HOJE)
    pdf(orc, 'jose souza', 'a.pdf', 'A')
    await executarImportacao(db, raiz, plano())
    pdf(orc, 'jose souza', 'b.pdf', 'B')
    const r = await executarImportacao(db, raiz, plano())
    expect(r).toMatchObject({ clientes: 0, pdfs: 1 })
    expect(clientes()).toHaveLength(1)
    expect(clientes()[0].telefone).toBe('11 98888-7777') // não mexe nos dados do cliente existente
    expect(listarDocumentos(db, existente.id)).toHaveLength(2)
  })

  it('PDF com o mesmo conteúdo, mesmo com outro nome, não é anexado de novo', async () => {
    pdf(orc, 'Maria', 'a.pdf', 'igual')
    await executarImportacao(db, raiz, plano())
    pdf(orc, 'Maria', 'copia-de-a.pdf', 'igual')
    const r = await executarImportacao(db, raiz, plano())
    expect(r.pdfs).toBe(0)
    expect(r.repetidos).toBe(2)
    expect(listarDocumentos(db, clientes()[0].id)).toHaveLength(1)
  })

  it('dois PDFs iguais no mesmo plano entram só uma vez; iguais em clientes diferentes entram nos dois', async () => {
    pdf(orc, 'Ana', 'a.pdf', 'mesmo')
    pdf(orc, 'Ana', 'b.pdf', 'mesmo')
    pdf(orc, 'Bia', 'a.pdf', 'mesmo')
    const r = await executarImportacao(db, raiz, plano())
    expect(r.pdfs).toBe(2)
    expect(r.repetidos).toBe(1)
  })

  it('cliente na Lixeira com o mesmo nome: não ressuscita nem cria outro; vai para o resultado', async () => {
    const c = criarCliente(db, { tipo: 'pessoa', nome: 'Maria Silva', telefone: '1' }, HOJE)
    moverParaLixeira(db, c.id, HOJE)
    pdf(orc, 'Maria Silva', 'a.pdf')
    pdf(orc, 'Bia', 'b.pdf')
    const r = await executarImportacao(db, raiz, plano())
    expect(r).toMatchObject({ clientes: 1, pdfs: 1, naLixeira: ['Maria Silva'] })
    expect(clientes().map((x) => x.nome)).toEqual(['Bia'])
    expect(listarDocumentos(db, c.id)).toHaveLength(0)
  })

  it('PDF com cabeçalho inválido vira falha e os outros continuam', async () => {
    pdf(orc, 'Maria', 'bom.pdf', 'bom')
    writeFileSync(join(orc, 'Maria', 'ruim.pdf'), 'isto não é um pdf')
    pdf(orc, 'Bia', 'bom2.pdf', 'bom2')
    const r = await executarImportacao(db, raiz, plano())
    expect(r.pdfs).toBe(2)
    expect(r.falhas).toHaveLength(1)
    expect(r.falhas[0].origem).toBe(join(orc, 'Maria', 'ruim.pdf'))
    expect(r.falhas[0].motivo).toMatch(/PDF/)
    // falha não deixa registro nem arquivo para trás; rodar de novo tenta só o que falta
    expect(listarDocumentos(db, clientes().find((c) => c.nome === 'Maria')!.id)).toHaveLength(1)
  })

  it('nomes com caracteres ilegais no Windows, ponto final e nome reservado funcionam', async () => {
    pdf(orc, 'Ana: "A/B"? *Cia*.', 'a.pdf')
    pdf(orc, 'CON', 'b.pdf')
    const r = await executarImportacao(db, raiz, plano())
    expect(r).toMatchObject({ clientes: 2, pdfs: 2, falhas: [] })
    for (const e of readdirSync(raiz)) expect(e).not.toMatch(/[\\/:*?"<>|]|[. ]$/)
  })

  it('plano malformado (tipo inventado) é recusado sem copiar nada', async () => {
    const ruim = { clientes: [{ nome: 'X', pdfs: [{ origem: join(orc, 'a.pdf'), tipo: 'apolice' }] }], ignorados: [] }
    await expect(executarImportacao(db, raiz, ruim as never)).rejects.toThrow(/plano/i)
    expect(clientes()).toHaveLength(0)
  })
})

describe('criarSessaoImportacao', () => {
  const nova = () => criarSessaoImportacao({ db: () => db, raizClientes: raiz })

  it('analisa as pastas escolhidas e só executa com o código da conferência, uma vez', async () => {
    pdf(orc, 'Maria', 'a.pdf')
    const s = nova()
    await expect(s.analisar()).rejects.toThrow(/pastas/i)
    s.definirPasta('orcamentos', orc)
    s.definirPasta('boletos', bol)
    const { token, plano } = await s.analisar()
    expect(plano.clientes).toHaveLength(1)
    await expect(s.executar('inventado')).rejects.toThrow(/confira/i)
    expect(clientes()).toHaveLength(0)
    expect((await s.executar(token)).pdfs).toBe(1)
    await expect(s.executar(token)).rejects.toThrow(/confira/i)
  })

  it('se as pastas mudaram depois da conferência, recusa e pede nova conferência', async () => {
    pdf(orc, 'Maria', 'a.pdf')
    const s = nova()
    s.definirPasta('orcamentos', orc)
    s.definirPasta('boletos', bol)
    const { token } = await s.analisar()
    pdf(orc, 'Maria', 'novo.pdf')
    await expect(s.executar(token)).rejects.toThrow(/mudaram/i)
    expect(clientes()).toHaveLength(0)
  })
})
