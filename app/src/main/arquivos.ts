import { createReadStream, mkdirSync, readdirSync } from 'node:fs'
import { lstat, mkdir, open, rm, stat, type FileHandle } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Db } from './banco'
import { inserirDocumento, nomesNoDiretorio } from './repos/documentos'
import { dataISOValida, hojeISO } from '@/shared/data'
import { nomeArquivoPdf, nomePastaSegura, nomeUnico } from '@/shared/dominio'
import { PRODUTOS, TIPOS_DOCUMENTO, type Documento, type NovoDocumento } from '@/shared/tipos'

export class ValidacaoPdf extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoPdf'
    Object.setPrototypeOf(this, ValidacaoPdf.prototype)
  }
}

const TAMANHO_MAXIMO = 200 * 1024 * 1024
/** Limite do trecho "detalhe" do nome da subpasta, para o caminho completo caber nos 260 caracteres do Windows. */
const DETALHE_MAXIMO = 30
/**
 * Limite da seguradora no nome do arquivo. Orçamento do caminho completo (limite de 259 no Windows):
 * "C:\Rassan\Clientes\" 19 + pasta do cliente (80 + " (nnnn)" 7) + "\" + subpasta (até 80) + "\" +
 * arquivo (data 10 + "_" + tipo 8 + "_" + seguradora 30 + " (nnnn)" 7 + ".pdf" 4) ≈ 250.
 */
const SEGURADORA_MAXIMA = 30

/** Pontos de substituição para testes: criar o destino e copiar o conteúdo. */
export interface IoArquivos {
  abrir?: (alvo: string) => Promise<FileHandle>
  copiar?: (origem: string, destino: FileHandle) => Promise<void>
}
const abrirExclusivo = (alvo: string) => open(alvo, 'wx')
async function copiarConteudo(origem: string, destino: FileHandle): Promise<void> {
  for await (const pedaco of createReadStream(origem)) await destino.write(pedaco as Buffer)
  await destino.sync()
}

/** Resolve `relativo` (sempre com "/") dentro de `raiz`; recusa absolutos, "..", barra invertida e unidade. */
export function caminhoDoDocumento(raiz: string, relativo: string): string {
  const partes = relativo.split('/')
  if (
    !relativo || relativo.includes('\\') || relativo.includes('\0') || isAbsolute(relativo) ||
    /^[a-zA-Z]:/.test(relativo) || partes.some((p) => p === '' || p === '.' || p === '..')
  ) {
    throw new Error('Caminho de arquivo inválido.')
  }
  const completo = resolve(raiz, ...partes)
  const r = relative(resolve(raiz), completo)
  if (r === '' || r === '..' || r.startsWith('..' + sep) || isAbsolute(r)) throw new Error('Caminho de arquivo inválido.')
  return completo
}

/** Nome de pasta com " (2)", " (3)"... se já estiver em uso (sem diferenciar caixa). */
function pastaLivre(base: string, usados: Set<string>): string {
  if (!usados.has(base.toLowerCase())) return base
  for (let n = 2; ; n++) {
    const c = `${base} (${n})`
    if (!usados.has(c.toLowerCase())) return c
  }
}

/**
 * Pasta do cliente (cria se não existir). O nome escolhido fica gravado em clientes.pasta_relativa:
 * renomear o cliente não renomeia a pasta, e clientes de mesmo nome nunca dividem pasta.
 */
export function pastaDoCliente(db: Db, raizClientes: string, clienteId: number): string {
  const c = db.prepare('SELECT nome, pasta_relativa FROM clientes WHERE id = ?').get(clienteId) as
    | { nome: string; pasta_relativa: string | null }
    | undefined
  if (!c) throw new ValidacaoPdf('Cliente não encontrado.')
  if (c.pasta_relativa) {
    const p = caminhoDoDocumento(raizClientes, c.pasta_relativa)
    mkdirSync(p, { recursive: true })
    return p
  }
  mkdirSync(raizClientes, { recursive: true })
  const usados = new Set<string>(
    (db.prepare('SELECT pasta_relativa FROM clientes WHERE pasta_relativa IS NOT NULL').all() as { pasta_relativa: string }[])
      .map((l) => l.pasta_relativa.toLowerCase())
  )
  for (const e of readdirSync(raizClientes)) usados.add(e.toLowerCase())
  const base = nomePastaSegura(c.nome)
  for (;;) {
    const nome = pastaLivre(base, usados)
    const p = caminhoDoDocumento(raizClientes, nome)
    try {
      mkdirSync(p) // sem recursive: falha se alguém criou no meio tempo
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === 'EEXIST') {
        usados.add(nome.toLowerCase())
        continue
      }
      throw erro
    }
    db.prepare('UPDATE clientes SET pasta_relativa = ? WHERE id = ?').run(nome, clienteId)
    return p
  }
}

/** Contrato do sinistro, se o sinistro é do cliente (a subpasta de sinistros não depende do produto). */
function contratoDoSinistro(db: Db, o: NovoDocumento): number {
  if (o.contratoId !== undefined || o.cotacaoId !== undefined) {
    throw new ValidacaoPdf('Um PDF não pode ser de sinistro e de contrato ou cotação ao mesmo tempo.')
  }
  if (o.tipo !== 'outro') throw new ValidacaoPdf('PDF de sinistro: o tipo do documento é "Outro".')
  const s = db.prepare(
    'SELECT c.id, c.cliente_id FROM sinistros s JOIN contratos c ON c.id = s.contrato_id WHERE s.id = ?'
  ).get(o.sinistroId) as { id: number; cliente_id: number } | undefined
  if (!s || s.cliente_id !== o.clienteId) throw new ValidacaoPdf('Sinistro não encontrado para este cliente.')
  return s.id
}

function nomeSubpasta(db: Db, o: NovoDocumento): string {
  if (o.sinistroId !== undefined) return 'Sinistros' // validado em contratoDoSinistro, logo depois
  if (o.cotacaoId !== undefined) {
    if (o.contratoId !== undefined) throw new ValidacaoPdf('Um PDF não pode ser de cotação e de contrato ao mesmo tempo.')
    const q = db.prepare('SELECT cliente_id, etapa FROM cotacoes WHERE id = ?').get(o.cotacaoId) as { cliente_id: number; etapa: string } | undefined
    if (!q || q.cliente_id !== o.clienteId) throw new ValidacaoPdf('Cotação não encontrada para este cliente.')
    if (!['nova', 'enviada', 'aguardando'].includes(q.etapa)) throw new ValidacaoPdf('Esta cotação já foi encerrada.')
    return 'Cotações'
  }
  if (o.contratoId === undefined) return o.tipo === 'cotacao' ? 'Cotações' : 'Geral'
  const ct = db.prepare('SELECT cliente_id, produto, campos_produto FROM contratos WHERE id = ?').get(o.contratoId) as
    | { cliente_id: number; produto: string; campos_produto: string }
    | undefined
  if (!ct || ct.cliente_id !== o.clienteId) throw new ValidacaoPdf('Contrato não encontrado para este cliente.')
  const rotulo = PRODUTOS.find((p) => p.id === ct.produto)?.rotulo ?? ct.produto
  let campos: Record<string, unknown> = {}
  try {
    campos = JSON.parse(ct.campos_produto) as Record<string, unknown>
  } catch {
    // sem detalhe
  }
  const chave = ct.produto === 'automovel' ? 'placa' : ct.produto === 'convenios_saude' ? 'operadora' : null
  const bruto = chave ? campos[chave] : null
  const detalhe = typeof bruto === 'string' ? Array.from(nomePastaSegura(bruto)).slice(0, DETALHE_MAXIMO).join('') : ''
  return nomePastaSegura(detalhe && typeof bruto === 'string' && bruto.trim() ? `${rotulo} - ${detalhe}` : rotulo)
}

async function validarOrigem(origem: string): Promise<number> {
  if (typeof origem !== 'string' || extname(origem).toLowerCase() !== '.pdf') {
    throw new ValidacaoPdf('O arquivo não é um PDF.')
  }
  let info
  try {
    info = await lstat(origem)
  } catch {
    throw new ValidacaoPdf('O arquivo não foi encontrado.')
  }
  if (info.isSymbolicLink()) throw new ValidacaoPdf('O arquivo é um atalho (link). Escolha o próprio PDF.')
  if (!info.isFile()) throw new ValidacaoPdf('O arquivo não é um PDF.')
  if (info.size === 0) throw new ValidacaoPdf('O arquivo está vazio.')
  if (info.size > TAMANHO_MAXIMO) throw new ValidacaoPdf('O arquivo é grande demais (máximo de 200 MB).')
  const fd = await open(origem, 'r')
  try {
    const buf = Buffer.alloc(5)
    const { bytesRead } = await fd.read(buf, 0, 5, 0)
    if (bytesRead < 5 || buf.toString('latin1') !== '%PDF-') throw new ValidacaoPdf('O arquivo não é um PDF.')
  } finally {
    await fd.close()
  }
  return info.size
}

/**
 * Copia (nunca move) o PDF para <raiz>/<Cliente>/<Subpasta>/AAAA-MM-DD_Tipo_Seguradora.pdf e registra no banco.
 * Nunca sobrescreve: o nome final é escolhido contra os arquivos da pasta e contra o banco, e a cópia usa
 * COPYFILE_EXCL (se outro processo criou o nome no meio tempo, tenta o próximo sufixo).
 */
export async function anexarPdf(db: Db, raizClientes: string, o: NovoDocumento, io: IoArquivos = {}): Promise<Documento> {
  if (!Object.prototype.hasOwnProperty.call(TIPOS_DOCUMENTO, o.tipo)) throw new ValidacaoPdf('Escolha o tipo do documento.')
  if (!dataISOValida(o.data)) throw new ValidacaoPdf('Informe uma data válida.')
  const existe = db.prepare('SELECT 1 FROM clientes WHERE id = ?').get(o.clienteId)
  if (!existe) throw new ValidacaoPdf('Cliente não encontrado.')
  const sub = nomeSubpasta(db, o)
  const contratoDeSinistro = o.sinistroId !== undefined ? contratoDoSinistro(db, o) : null
  const tamanho = await validarOrigem(o.origem)

  const pastaCliente = pastaDoCliente(db, raizClientes, o.clienteId)
  const nomePasta = basename(pastaCliente)
  const destino = caminhoDoDocumento(raizClientes, `${nomePasta}/${sub}`)
  await mkdir(destino, { recursive: true })
  const seguradoraNoNome = o.seguradora
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').slice(0, SEGURADORA_MAXIMA)
  const base = nomeArquivoPdf(o.data, o.tipo, seguradoraNoNome)
  const prefixo = `${nomePasta}/${sub}/`

  let final = ''
  for (let tentativa = 0; ; tentativa++) {
    if (tentativa > 10_000) throw new Error('Não foi possível escolher um nome para o arquivo.')
    const nome = nomeUnico(base, [...readdirSync(destino), ...nomesNoDiretorio(db, prefixo)])
    const alvo = join(destino, nome)
    // Criação exclusiva: se abrir falhar, o arquivo NÃO é nosso e nunca é removido.
    let fh: FileHandle
    try {
      fh = await (io.abrir ?? abrirExclusivo)(alvo)
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === 'EEXIST') continue
      throw erro
    }
    // A partir daqui o arquivo foi criado por esta chamada: qualquer falha o remove.
    try {
      await (io.copiar ?? copiarConteudo)(o.origem, fh)
    } catch (erro) {
      await fh.close().catch(() => undefined)
      await rm(alvo, { force: true }).catch(() => undefined)
      throw erro
    }
    await fh.close().catch(() => undefined)
    final = alvo
    break
  }

  try {
    const copiado = await stat(final)
    const atual = await stat(o.origem)
    if (copiado.size !== atual.size || copiado.size !== tamanho) {
      throw new Error('A cópia do PDF não ficou igual ao original. Tente de novo.')
    }
    return inserirDocumento(db, {
      clienteId: o.clienteId,
      contratoId: contratoDeSinistro ?? o.contratoId ?? null,
      cotacaoId: o.cotacaoId ?? null,
      sinistroId: o.sinistroId ?? null,
      tipo: o.tipo,
      caminhoRelativo: `${prefixo}${basename(final)}`,
      nomeOriginal: basename(o.origem),
      data: o.data,
      seguradora: o.seguradora.trim() || null,
      criadoEm: hojeISO()
    })
  } catch (erro) {
    await rm(final, { force: true }).catch(() => undefined) // desfaz a cópia: nada de arquivo sem registro
    throw erro
  }
}

