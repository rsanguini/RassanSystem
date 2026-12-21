import { createHash } from 'node:crypto'
import {
  closeSync, copyFileSync, createReadStream, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync,
  rmdirSync, rmSync, statSync, writeSync
} from 'node:fs'
import { lstat, mkdir, open, readdir, rm, stat, utimes, type FileHandle } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path'
import Database from 'better-sqlite3-multiple-ciphers'
import type { Carimbo, EstadoBackup, FalhaBackup, ItemBackup, ResultadoBackup } from '@/shared/api'
import { agoraLocal, hojeISO } from '@/shared/data'
import {
  carimbo, carimboParaAgora, carimboValido, diasEntre, idBackupValido, lerCarimboAntes, lerCarimboBanco, nomeArquivoBanco,
  nomeArquivoChaves, PREFIXO_ANTES, selecionarParaManter
} from '@/shared/retencao'
import { abrirBanco, type Db } from './banco'
import { NOME_BANCO, NOME_CHAVES, NOME_CONFIG_BACKUP } from './config'

/*
 * Backup e restauração. Regras que valem para tudo aqui:
 * - nada é escrito direto no nome final: grava em ".tmp" na mesma pasta e só renomeia depois de conferir;
 *   em falha, apaga só o ".tmp" criado por nós e deixa as cópias anteriores intactas;
 * - a cópia do banco é feita com VACUUM INTO na conexão aberta (nunca copiando o arquivo aberto). Conferido neste
 *   build: o arquivo sai criptografado com a mesma chave (sem o cabeçalho "SQLite format 3", não abre sem a chave).
 *   O db.backup() do better-sqlite3 recusa ("incompatible source and target databases") com a criptografia ligada;
 * - só se apagam arquivos com o nome exato rassan-AAAA-MM-DD-HHMM.db / chaves-AAAA-MM-DD-HHMM.json, só depois de
 *   a cópia nova ser conferida e nunca o conjunto mais novo. O espelho de PDFs nunca apaga nada.
 */

const MAGICA_SQLITE = Buffer.from('SQLite format 3\0', 'latin1')
const SUFIXO_TMP = '.tmp'
/** Espelho: tolerância de data de modificação (discos FAT/exFAT guardam a hora com 2 s de resolução). */
const TOLERANCIA_MTIME_MS = 2000
export const PASTA_ESPELHO = 'Clientes'

/** Pontos de substituição para testes (mesmo estilo de IoArquivos em arquivos.ts). */
export interface IoBackup {
  /** Grava a cópia criptografada do banco aberto em `destino` (que ainda não existe). */
  copiarBanco?: (db: Db, destino: string) => void
  /** Copia um arquivo fechado para `destino` (cria ou sobrescreve) e força para o disco. */
  copiarArquivo?: (origem: string, destino: string) => Promise<void>
  /** Apaga uma cópia velha (só usada pela poda). */
  apagar?: (caminho: string) => Promise<void>
  /** Renomeia (troca atômica). No Windows pode falhar por instantes (antivírus, indexador): ver comRetentativa. */
  renomear?: (de: string, para: string) => void
  /** Espera entre tentativas (os testes passam uma que não espera). */
  dormir?: (ms: number) => Promise<void>
}

const TEMPORARIOS = new Set(['EPERM', 'EBUSY', 'EACCES'])

/**
 * Repete `fn` só para erros passageiros do Windows (EPERM, EBUSY, EACCES), até 5 tentativas, com espera
 * crescente (100, 200, 400, 800 ms). Qualquer outro erro sobe na hora.
 */
export async function comRetentativa<T>(fn: () => T, dormir: (ms: number) => Promise<void>, tentativas = 5): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return fn()
    } catch (erro) {
      const codigo = (erro as { code?: unknown })?.code
      if (i >= tentativas || typeof codigo !== 'string' || !TEMPORARIOS.has(codigo)) throw erro
      await dormir(100 * 2 ** (i - 1))
    }
  }
}

export function copiarBancoPadrao(db: Db, destino: string): void {
  db.prepare('VACUUM INTO ?').run(destino)
}

async function escreverTudo(fh: FileHandle, dados: Buffer): Promise<void> {
  let feito = 0
  while (feito < dados.length) {
    const { bytesWritten } = await fh.write(dados, feito, dados.length - feito)
    if (bytesWritten <= 0) throw new Error('Falha ao gravar.')
    feito += bytesWritten
  }
}

export async function copiarArquivoPadrao(origem: string, destino: string): Promise<void> {
  const fh = await open(destino, 'w')
  try {
    for await (const pedaco of createReadStream(origem)) await escreverTudo(fh, pedaco as Buffer)
    await fh.sync()
  } finally {
    await fh.close()
  }
  const [a, b] = [statSync(origem).size, statSync(destino).size]
  if (a !== b) throw new Error('A cópia ficou com tamanho diferente do original.')
}

const apagarPadrao = (c: string) => rm(c)

function io(o: IoBackup = {}): Required<IoBackup> {
  return {
    copiarBanco: o.copiarBanco ?? copiarBancoPadrao,
    copiarArquivo: o.copiarArquivo ?? copiarArquivoPadrao,
    apagar: o.apagar ?? apagarPadrao,
    renomear: o.renomear ?? renameSync,
    dormir: o.dormir ?? ((ms) => new Promise((res) => setTimeout(res, ms)))
  }
}

const renomear = (es: Required<IoBackup>, de: string, para: string) => comRetentativa(() => es.renomear(de, para), es.dormir)

/** Força para o disco um arquivo já escrito (ex.: saída do VACUUM INTO). */
function sincronizar(caminho: string): void {
  const fd = openSync(caminho, 'r+')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

/** Remove um temporário criado por nós; nunca lança. */
function removerTmp(caminho: string): void {
  try {
    rmSync(caminho, { force: true })
  } catch {
    // fica para a próxima limpeza
  }
}

function pastaExiste(p: string | undefined | null): p is string {
  if (!p) return false
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

const hashArquivo = (c: string) => createHash('sha256').update(readFileSync(c)).digest('hex')

function chaveHex(chave: Buffer): string {
  if (!Buffer.isBuffer(chave) || chave.length !== 32) throw new Error('A chave mestra deve ter 32 bytes.')
  return chave.toString('hex')
}

// ---------------------------------------------------------------------------------------------
// Conferência

/**
 * true só se o arquivo for um banco criptografado (sem o cabeçalho em claro) que abre com esta chave,
 * passa no PRAGMA integrity_check e tem a tabela de clientes legível. Abre só para leitura.
 */
export function verificarCopia(arquivo: string, chaveMestra: Buffer): boolean {
  let db: Database.Database | undefined
  try {
    const hex = chaveHex(chaveMestra)
    const st = statSync(arquivo)
    if (!st.isFile() || st.size < 512) return false
    const fd = openSync(arquivo, 'r')
    const cab = Buffer.alloc(16)
    try {
      readSync(fd, cab, 0, 16, 0)
    } finally {
      closeSync(fd)
    }
    if (cab.equals(MAGICA_SQLITE)) return false // banco sem criptografia nunca conta como cópia boa
    db = new Database(arquivo, { readonly: true, fileMustExist: true })
    db.pragma(`key = "x'${hex}'"`)
    const r = db.pragma('integrity_check') as { integrity_check: string }[]
    if (r.length !== 1 || r[0].integrity_check !== 'ok') return false
    db.prepare('SELECT count(*) FROM clientes').get()
    return true
  } catch {
    return false
  } finally {
    try {
      db?.close()
    } catch {
      // ignora
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Conjuntos (banco + chaves com o mesmo carimbo)

function carimbosDaPasta(pasta: string): Carimbo[] {
  try {
    return readdirSync(pasta).map(lerCarimboBanco).filter((c): c is string => c !== null)
  } catch {
    return []
  }
}

function maisNovo(pasta: string, limite?: Carimbo): Carimbo | null {
  const cs = carimbosDaPasta(pasta).filter((c) => !limite || c <= limite).sort()
  return cs.length ? cs[cs.length - 1] : null
}

/** Grava o conjunto `c` em `pasta`: banco e chaves em .tmp, confere o banco e só então renomeia. */
async function gravarConjunto(
  pasta: string,
  c: Carimbo,
  produzir: (tmp: string) => Promise<void>,
  chavesOrigem: string,
  chaveMestra: Buffer,
  es: Required<IoBackup>,
  avisos: string[]
): Promise<boolean> {
  const finalBanco = join(pasta, nomeArquivoBanco(c))
  const finalChaves = join(pasta, nomeArquivoChaves(c))
  const tmpBanco = finalBanco + SUFIXO_TMP
  const tmpChaves = finalChaves + SUFIXO_TMP
  let comChaves = false
  try {
    removerTmp(tmpBanco)
    removerTmp(tmpChaves)
    await produzir(tmpBanco)
    if (!verificarCopia(tmpBanco, chaveMestra)) {
      removerTmp(tmpBanco)
      return false
    }
    if (existsSync(chavesOrigem)) {
      await es.copiarArquivo(chavesOrigem, tmpChaves)
      if (!readFileSync(tmpChaves).equals(readFileSync(chavesOrigem))) throw new Error('cópia das chaves diferente')
      comChaves = true
    } else {
      avisos.push('O arquivo de chaves não foi encontrado; este backup ficou sem a cópia das chaves.')
    }
    if (comChaves) await renomear(es, tmpChaves, finalChaves)
    await renomear(es, tmpBanco, finalBanco)
    return true
  } catch {
    removerTmp(tmpBanco)
    removerTmp(tmpChaves)
    return false
  }
}

/** Apaga os conjuntos que a retenção não mantém. Nunca o recém-gravado; falha ao apagar vira aviso. */
async function podar(pasta: string, hoje: string, recemGravado: Carimbo, es: Required<IoBackup>): Promise<string[]> {
  const avisos: string[] = []
  const cs = carimbosDaPasta(pasta)
  const manter = new Set(selecionarParaManter(cs.map((c) => ({ arquivo: c, criadaEm: carimboParaAgora(c) })), hoje))
  manter.add(recemGravado)
  for (const c of cs) {
    if (manter.has(c)) continue
    for (const nome of [nomeArquivoBanco(c), nomeArquivoChaves(c)]) {
      const alvo = join(pasta, nome)
      if (!existsSync(alvo)) continue
      try {
        await es.apagar(alvo)
      } catch {
        avisos.push(`Não foi possível apagar a cópia antiga ${nome}.`)
      }
    }
  }
  return avisos
}

// ---------------------------------------------------------------------------------------------
// Espelho dos PDFs

export interface ResultadoEspelho {
  copiados: number
  falhas: number
  /** a pasta de destino sumiu (disco removido): parou no meio */
  abortado: boolean
}

/**
 * Nome livre para guardar a versão anterior de um arquivo do espelho: "<nome>.anterior-AAAA-MM-DD-HHMM<ext>"
 * (com -2, -3… se já existir). Exportado para testes.
 */
export function nomeVersaoAnterior(caminho: string, c: Carimbo): string {
  const ext = extname(caminho)
  const base = caminho.slice(0, caminho.length - ext.length)
  const primeiro = `${base}.anterior-${c}${ext}`
  if (!existsSync(primeiro)) return primeiro
  for (let n = 2; ; n++) {
    const outro = `${base}.anterior-${c}-${n}${ext}`
    if (!existsSync(outro)) return outro
  }
}

function carimboSeguro(agora: () => string): Carimbo {
  try {
    return carimbo(agora())
  } catch {
    return carimbo(agoraLocal())
  }
}

/**
 * Espelha `origem` em `destino`: copia só arquivo novo ou com tamanho/data diferentes (via .tmp + renomear),
 * ignora atalhos (symlinks) e NUNCA apaga nada no destino. Se o arquivo já existe no espelho e mudou, a versão
 * antiga é guardada com o nome "<nome>.anterior-AAAA-MM-DD-HHMM.pdf" antes de o novo entrar (nunca é sobrescrita).
 * Exige que a pasta acima de `destino` exista (não recria um disco externo que sumiu).
 * `agora` (AAAA-MM-DDTHH:MM local) dá o carimbo das versões anteriores.
 */
export async function espelharPdfs(
  origem: string,
  destino: string,
  ioBackup: IoBackup = {},
  agora: () => string = () => agoraLocal()
): Promise<ResultadoEspelho> {
  const es = io(ioBackup)
  const r: ResultadoEspelho = { copiados: 0, falhas: 0, abortado: false }
  const base = dirname(destino)
  if (!pastaExiste(origem)) return r
  if (!pastaExiste(base)) return { ...r, abortado: true }
  const pilha: string[] = ['']
  while (pilha.length > 0) {
    const rel = pilha.pop()!
    let entradas
    try {
      entradas = await readdir(join(origem, rel), { withFileTypes: true })
    } catch {
      r.falhas++
      continue
    }
    for (const e of entradas) {
      const relE = rel ? join(rel, e.name) : e.name
      const o = join(origem, relE)
      const d = join(destino, relE)
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) {
        pilha.push(relE)
        continue
      }
      if (!e.isFile() || e.name.endsWith(SUFIXO_TMP)) continue
      const tmp = d + SUFIXO_TMP
      try {
        const so = await lstat(o)
        if (!so.isFile()) continue
        let existeNoEspelho = false
        try {
          const sd = await stat(d)
          if (sd.isFile() && sd.size === so.size && Math.abs(sd.mtimeMs - so.mtimeMs) < TOLERANCIA_MTIME_MS) continue
          existeNoEspelho = sd.isFile()
        } catch {
          // não existe no espelho: copiar
        }
        if (!pastaExiste(base)) return { ...r, abortado: true }
        await mkdir(dirname(d), { recursive: true })
        await rm(tmp, { force: true })
        await es.copiarArquivo(o, tmp)
        await utimes(tmp, so.atime, so.mtime)
        if (existeNoEspelho) {
          // guarda a versão antiga com outro nome (nunca apaga nem sobrescreve) e só então põe a nova no lugar
          const anterior = nomeVersaoAnterior(d, carimboSeguro(agora))
          await renomear(es, d, anterior)
          try {
            await renomear(es, tmp, d)
          } catch (erro) {
            try {
              await renomear(es, anterior, d)
            } catch {
              // a versão antiga continua guardada com o nome .anterior-…
            }
            throw erro
          }
        } else {
          await renomear(es, tmp, d)
        }
        r.copiados++
      } catch {
        removerTmp(tmp)
        r.falhas++
        if (!pastaExiste(base)) return { ...r, abortado: true }
      }
    }
  }
  return r
}

// ---------------------------------------------------------------------------------------------
// Backup

export interface OpcoesBackup {
  /** banco aberto (a cópia sai dele com VACUUM INTO) */
  db: Db
  /** para conferir a cópia */
  chaveMestra: Buffer
  raizDados: string
  raizClientes: string
  pastaBackups: string
  pastaExterna?: string
  /** AAAA-MM-DDTHH:MM local */
  agora: string
  io?: IoBackup
}

export async function executarBackup(o: OpcoesBackup): Promise<ResultadoBackup> {
  const es = io(o.io)
  const c = carimbo(o.agora)
  const hoje = o.agora.slice(0, 10)
  const arquivo = nomeArquivoBanco(c)
  const avisos: string[] = []
  const chavesOrigem = join(o.raizDados, NOME_CHAVES)
  const doBanco = async (tmp: string) => {
    es.copiarBanco(o.db, tmp)
    sincronizar(tmp)
  }

  let local = false
  try {
    mkdirSync(o.pastaBackups, { recursive: true })
    local = await gravarConjunto(o.pastaBackups, c, doBanco, chavesOrigem, o.chaveMestra, es, avisos)
  } catch {
    local = false
  }
  if (local) avisos.push(...(await podar(o.pastaBackups, hoje, c, es)))
  else avisos.push('A cópia do banco neste computador não foi feita. As cópias anteriores continuam guardadas.')

  let externo = false
  const ext = o.pastaExterna
  let externoMotivo: ResultadoBackup['externoMotivo'] = !ext ? 'sem_disco' : pastaExiste(ext) ? null : 'desconectado'
  if (ext && externoMotivo === null) {
    const copiaLocal = join(o.pastaBackups, arquivo)
    const produzir = local ? (tmp: string) => es.copiarArquivo(copiaLocal, tmp) : doBanco
    try {
      externo = await gravarConjunto(ext, c, produzir, chavesOrigem, o.chaveMestra, es, [])
    } catch {
      externo = false
    }
    if (externo) avisos.push(...(await podar(ext, hoje, c, es)))
  }

  const agoraBackup = () => o.agora
  const m1 = await espelharPdfs(o.raizClientes, join(o.pastaBackups, PASTA_ESPELHO), es, agoraBackup)
  let m2: ResultadoEspelho = { copiados: 0, falhas: 0, abortado: false }
  if (externo && ext) {
    m2 = await espelharPdfs(o.raizClientes, join(ext, PASTA_ESPELHO), es, agoraBackup)
    if (m2.abortado) externo = false
  }
  const falhasPdf = m1.falhas + m2.falhas
  if (falhasPdf > 0) avisos.push(`${falhasPdf} ${falhasPdf === 1 ? 'PDF não pôde ser copiado' : 'PDFs não puderam ser copiados'}.`)

  if (externoMotivo === null && !externo) externoMotivo = pastaExiste(ext) ? 'falhou' : 'desconectado'
  return { local, externo, conferido: local, arquivo, pdfsCopiados: m1.copiados + m2.copiados, falhasPdf, avisos, externoMotivo }
}

// ---------------------------------------------------------------------------------------------
// Restauração

export interface OpcoesRestaurar {
  /** arquivo do banco a restaurar (já resolvido pelo main a partir de um id) */
  copia: string
  /** cópia das chaves do mesmo conjunto; só é usada se chaves.json não existir (ou com trocarChaves) */
  chavesDaCopia?: string | null
  /** troca chaves.json pela cópia do conjunto mesmo que exista (só quando o atual está estragado; ele fica guardado antes) */
  trocarChaves?: boolean
  raizDados: string
  pastaBackups: string
  chaveMestra: Buffer
  agora: string
  io?: IoBackup
}

/** Copia via .tmp + renomear e confere byte a byte. */
async function copiarConferindo(origem: string, destino: string, es: Required<IoBackup>): Promise<void> {
  const tmp = destino + SUFIXO_TMP
  try {
    removerTmp(tmp)
    await es.copiarArquivo(origem, tmp)
    if (hashArquivo(tmp) !== hashArquivo(origem)) throw new Error('cópia diferente do original')
    await renomear(es, tmp, destino)
  } catch (erro) {
    removerTmp(tmp)
    throw erro
  }
}

function pastaNova(base: string): string {
  if (!existsSync(base)) return base
  for (let n = 2; ; n++) if (!existsSync(`${base}-${n}`)) return `${base}-${n}`
}

/**
 * Troca o banco atual por `copia`. Recusa se a cópia não conferir com a chave. Antes de tocar em qualquer coisa,
 * guarda o estado atual em Backups\antes-da-restauracao-AAAA-MM-DD-HHMM e confere essa cópia. O banco atual só é
 * trocado no último passo, por renomeação atômica; qualquer falha antes disso deixa o banco atual como estava.
 * chaves.json nunca é trocado se existir (a chave mestra não muda); só é restaurado se estiver faltando.
 * O banco precisa estar FECHADO (o main fecha pelo serviço de acesso).
 */
export async function restaurar(o: OpcoesRestaurar): Promise<{ pastaAntes: string }> {
  const es = io(o.io)
  if (!verificarCopia(o.copia, o.chaveMestra)) {
    throw new Error('Este backup não abre com a sua chave ou está danificado. Nada foi alterado.')
  }
  const c = carimbo(o.agora)
  const vivo = join(o.raizDados, NOME_BANCO)
  const chavesVivo = join(o.raizDados, NOME_CHAVES)
  const laterais = ['-journal', '-wal', '-shm'].map((s) => vivo + s).filter((l) => existsSync(l))

  // 1) estado atual
  const pastaAntes = pastaNova(join(o.pastaBackups, PREFIXO_ANTES + c))
  try {
    mkdirSync(pastaAntes, { recursive: true })
    if (existsSync(vivo)) {
      const finalAntes = join(pastaAntes, NOME_BANCO)
      if (laterais.length === 0 && verificarCopia(vivo, o.chaveMestra)) {
        // banco bom e fechado limpo: cópia pelo mesmo método do backup, conferida
        const tmp = finalAntes + SUFIXO_TMP
        try {
          const atual = abrirBanco(vivo, o.chaveMestra)
          try {
            es.copiarBanco(atual, tmp)
          } finally {
            atual.close()
          }
          sincronizar(tmp)
          if (!verificarCopia(tmp, o.chaveMestra)) throw new Error('cópia do estado atual não conferiu')
          await renomear(es, tmp, finalAntes)
        } catch (erro) {
          removerTmp(tmp)
          throw erro
        }
      } else {
        // banco ilegível ou com diário pendente: guarda os bytes exatamente como estão
        await copiarConferindo(vivo, finalAntes, es)
        for (const l of laterais) await copiarConferindo(l, join(pastaAntes, basename(l)), es)
      }
    }
    if (existsSync(chavesVivo)) await copiarConferindo(chavesVivo, join(pastaAntes, NOME_CHAVES), es)
  } catch {
    throw new Error('Não foi possível guardar o estado atual antes de restaurar. Nada foi alterado.')
  }

  // 2) cópia do backup ao lado do banco atual, conferida
  const tmpVivo = `${vivo}.restaurando${SUFIXO_TMP}`
  const afastados: [string, string][] = []
  try {
    mkdirSync(o.raizDados, { recursive: true }) // computador novo: a pasta Dados ainda não existe
    removerTmp(tmpVivo)
    await es.copiarArquivo(o.copia, tmpVivo)
    if (!verificarCopia(tmpVivo, o.chaveMestra)) throw new Error('cópia não conferiu')
    // 3) diário/WAL do banco antigo não pode ser aplicado sobre o restaurado: afasta (já está guardado no passo 1)
    for (const l of laterais) {
      const novo = `${l}.${PREFIXO_ANTES}${c}`
      await renomear(es, l, novo)
      afastados.push([l, novo])
    }
    await renomear(es, tmpVivo, vivo)
  } catch {
    removerTmp(tmpVivo)
    for (const [l, novo] of afastados.reverse()) {
      try {
        await renomear(es, novo, l)
      } catch {
        // continua guardado em pastaAntes
      }
    }
    throw new Error('Não foi possível restaurar. O banco atual não foi alterado.')
  }

  // 4) chaves só se estiverem faltando (ou estragadas, com trocarChaves)
  if ((o.trocarChaves || !existsSync(chavesVivo)) && o.chavesDaCopia && existsSync(o.chavesDaCopia)) {
    try {
      await copiarConferindo(o.chavesDaCopia, chavesVivo, es)
    } catch {
      throw new Error(
        `Os dados foram restaurados, mas não foi possível copiar o arquivo de chaves. Antes de abrir o programa, copie ` +
          `${basename(o.chavesDaCopia)} (em ${dirname(o.chavesDaCopia)}) para ${chavesVivo} — veja docs/recuperacao.md.`
      )
    }
  }

  // 5) o banco restaurado precisa abrir
  try {
    abrirBanco(vivo, o.chaveMestra).close()
  } catch {
    throw new Error(`O banco restaurado não abriu. O estado anterior está guardado em ${pastaAntes}.`)
  }
  return { pastaAntes }
}

// ---------------------------------------------------------------------------------------------
// Cópia antes de atualizar o banco (migração)

export const PREFIXO_ANTES_MIGRACAO = 'antes-da-migracao-'

export class CopiaAntesDaMigracaoFalhou extends Error {
  constructor(causa?: unknown) {
    super('Não foi possível fazer a cópia de segurança antes de atualizar os dados. Nada foi alterado.', { cause: causa })
    this.name = 'CopiaAntesDaMigracaoFalhou'
    Object.setPrototypeOf(this, CopiaAntesDaMigracaoFalhou.prototype)
  }
}

export interface OpcoesCopiaMigracao {
  /** banco aberto, ainda na versão antiga */
  db: Db
  chaveMestra: Buffer
  /** pasta de chaves.json (copiado junto, se existir) */
  raizDados: string
  pastaBackups: string
  /** AAAA-MM-DDTHH:MM local */
  agora: string
  de: number
  para: number
  /** para testes: troca o VACUUM INTO */
  copiarBanco?: (db: Db, destino: string) => void
}

/**
 * Antes de migrar um banco com dados: grava Backups\antes-da-migracao-vDE-para-vPARA-AAAA-MM-DD-HHMM\rassan.db (VACUUM INTO,
 * criptografado, conferido com a chave e o integrity_check) e uma cópia conferida de chaves.json. Tudo síncrono e
 * "fecha em falha": qualquer problema lança e a migração não acontece. Nunca sobrescreve uma pasta anterior.
 */
export function copiarAntesDaMigracao(o: OpcoesCopiaMigracao): string {
  const falha = (causa: unknown) => new CopiaAntesDaMigracaoFalhou(causa)
  let pasta: string
  try {
    pasta = pastaNova(join(o.pastaBackups, `${PREFIXO_ANTES_MIGRACAO}v${o.de}-para-v${o.para}-${carimbo(o.agora)}`))
    mkdirSync(pasta, { recursive: true })
  } catch (erro) {
    throw falha(erro)
  }
  const final = join(pasta, NOME_BANCO)
  const tmp = final + SUFIXO_TMP
  const chavesVivo = join(o.raizDados, NOME_CHAVES)
  const chavesFinal = join(pasta, NOME_CHAVES)
  try {
    ;(o.copiarBanco ?? copiarBancoPadrao)(o.db, tmp)
    sincronizar(tmp)
    if (!verificarCopia(tmp, o.chaveMestra)) throw new Error('a cópia do banco não conferiu')
    renameSync(tmp, final)
    if (existsSync(chavesVivo)) {
      const tmpChaves = chavesFinal + SUFIXO_TMP
      try {
        copyFileSync(chavesVivo, tmpChaves)
        sincronizar(tmpChaves)
        if (hashArquivo(tmpChaves) !== hashArquivo(chavesVivo)) throw new Error('a cópia das chaves não conferiu')
        renameSync(tmpChaves, chavesFinal)
      } finally {
        removerTmp(tmpChaves)
      }
    }
  } catch (erro) {
    removerTmp(tmp)
    try {
      if (!existsSync(final) && readdirSync(pasta).length === 0) rmdirSync(pasta) // só a pasta vazia criada agora
    } catch {
      // fica a pasta vazia
    }
    throw falha(erro)
  }
  return pasta
}

// ---------------------------------------------------------------------------------------------
// Lista, resolução de id, estado e configuração

export interface PastasBackup {
  pastaBackups: string
  pastaExterna?: string | null
}

const ORDEM_ORIGEM = { local: 0, externo: 1, antes: 2 } as const

export function listarBackups(p: PastasBackup): ItemBackup[] {
  const itens: ItemBackup[] = carimbosDaPasta(p.pastaBackups).map((c) => ({ id: `local:${c}`, carimbo: c, origem: 'local' }))
  try {
    for (const n of readdirSync(p.pastaBackups)) {
      const c = lerCarimboAntes(n)
      if (c && existsSync(join(p.pastaBackups, n, NOME_BANCO))) itens.push({ id: `antes:${c}`, carimbo: c, origem: 'antes' })
    }
  } catch {
    // pasta ainda não existe
  }
  if (pastaExiste(p.pastaExterna)) {
    for (const c of carimbosDaPasta(p.pastaExterna)) itens.push({ id: `externo:${c}`, carimbo: c, origem: 'externo' })
  }
  return itens.sort((a, b) =>
    a.carimbo !== b.carimbo ? (a.carimbo < b.carimbo ? 1 : -1) : ORDEM_ORIGEM[a.origem] - ORDEM_ORIGEM[b.origem]
  )
}

/** id vindo do renderer → arquivo dentro das pastas conhecidas. Nunca aceita caminho. */
export function resolverBackup(id: unknown, p: PastasBackup): { copia: string; chaves: string | null } {
  const v = idBackupValido(id)
  if (!v) throw new Error('Backup inválido.')
  let copia: string
  let chaves: string
  if (v.origem === 'antes') {
    const pasta = join(p.pastaBackups, PREFIXO_ANTES + v.carimbo)
    copia = join(pasta, NOME_BANCO)
    chaves = join(pasta, NOME_CHAVES)
  } else {
    const pasta = v.origem === 'local' ? p.pastaBackups : p.pastaExterna
    if (!pasta) throw new Error('Este backup não foi encontrado.')
    copia = join(pasta, nomeArquivoBanco(v.carimbo))
    chaves = join(pasta, nomeArquivoChaves(v.carimbo))
  }
  try {
    if (!statSync(copia).isFile()) throw new Error()
  } catch {
    throw new Error('Este backup não foi encontrado.')
  }
  return { copia, chaves: existsSync(chaves) ? chaves : null }
}

export function estadoBackup(o: {
  pastaBackups: string
  pastaExterna?: string | null
  hoje: string
  /** AAAA-MM-DDTHH:MM: carimbos depois disto (relógio errado) são ignorados; sem ele, o fim de `hoje` */
  agora?: string
  /** última cópia externa vista (config), usada quando o disco está desconectado */
  ultimoExternoConhecido?: string | null
  ultimaFalha?: FalhaBackup | null
}): EstadoBackup {
  const limite = o.agora ? carimbo(o.agora) : `${o.hoje}-2359`
  const pastaExterna = o.pastaExterna || null
  const externoConectado = pastaExiste(pastaExterna)
  let ultimoExterno: Carimbo | null = null
  if (externoConectado) ultimoExterno = maisNovo(pastaExterna!, limite)
  else if (pastaExterna && carimboValido(o.ultimoExternoConhecido) && o.ultimoExternoConhecido <= limite) {
    ultimoExterno = o.ultimoExternoConhecido
  }
  const ultimoLocal = maisNovo(o.pastaBackups, limite)
  const dias = (c: Carimbo | null) => (c ? Math.max(0, diasEntre(c.slice(0, 10), o.hoje)) : null)
  const diasSemExterno = dias(ultimoExterno)
  const diasSemLocal = dias(ultimoLocal)
  return {
    ultimoLocal,
    ultimoExterno,
    pastaExterna,
    externoConectado,
    externoAtrasado: !!pastaExterna && (diasSemExterno === null || diasSemExterno > 7),
    diasSemExterno,
    diasSemLocal,
    localAtrasado: diasSemLocal !== null && diasSemLocal > 2,
    ultimaFalha: o.ultimaFalha ?? null
  }
}

export interface ConfigBackup {
  pastaExterna?: string
  /** carimbo da última cópia externa bem-sucedida (para o aviso quando o disco está desconectado) */
  ultimoExterno?: string
}

export function lerConfigBackup(raizDados: string): ConfigBackup {
  try {
    const bruto = JSON.parse(readFileSync(join(raizDados, NOME_CONFIG_BACKUP), 'utf8')) as Record<string, unknown>
    const c: ConfigBackup = {}
    if (typeof bruto.pastaExterna === 'string' && isAbsolute(bruto.pastaExterna)) c.pastaExterna = bruto.pastaExterna
    if (carimboValido(bruto.ultimoExterno)) c.ultimoExterno = bruto.ultimoExterno
    return c
  } catch {
    return {}
  }
}

export function gravarConfigBackup(raizDados: string, c: ConfigBackup): void {
  mkdirSync(raizDados, { recursive: true })
  const final = join(raizDados, NOME_CONFIG_BACKUP)
  const tmp = final + SUFIXO_TMP
  const fd = openSync(tmp, 'w')
  try {
    writeSync(fd, JSON.stringify(c, null, 2))
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(tmp, final)
}

/** A pasta externa não pode ficar dentro nem acima das pastas do programa (o espelho cairia dentro de si). */
export function pastaExternaPermitida(pasta: string, protegidas: string[]): boolean {
  if (typeof pasta !== 'string' || !isAbsolute(pasta)) return false
  const norm = (p: string) => resolve(p).replace(/[\\/]+$/, '').toLowerCase()
  const a = norm(pasta)
  return protegidas.every((p) => {
    const b = norm(p)
    return a !== b && !a.startsWith(b + sep) && !b.startsWith(a + sep)
  })
}

// ---------------------------------------------------------------------------------------------
// Agendamento

export interface Instante {
  /** AAAA-MM-DD local */
  data: string
  hora: number
  minuto: number
  segundo: number
}

export interface Relogio {
  agora(): Instante
  esperar(ms: number, fn: () => void): unknown
  cancelar(h: unknown): void
}

export const relogioReal: Relogio = {
  agora() {
    const d = new Date()
    return { data: hojeISO(d), hora: d.getHours(), minuto: d.getMinutes(), segundo: d.getSeconds() }
  },
  esperar: (ms, fn) => setTimeout(fn, ms),
  cancelar: (h) => clearTimeout(h as ReturnType<typeof setTimeout>)
}

const ALVO_MIN = 12 * 60 + 30
/** Acorda no máximo a cada 5 min: resiste a suspensão do computador e a mudança no relógio. */
const ESPERA_MAXIMA_MS = 5 * 60_000

/**
 * Backup diário às 12h30. Ao começar, se já passou das 12h30 e não há backup de hoje, executa uma vez.
 * Erros vão para `aoErro`, nunca para o temporizador. `executar` deve ser serializado (umaDeCadaVez).
 */
export function agendarBackups(
  executar: () => Promise<void>,
  relogio: Relogio,
  opcoes: { ultimoBackup?: () => Carimbo | null; aoErro?: (erro: unknown) => void } = {}
): { parar(): void } {
  let parado = false
  let h: unknown = null
  let diaFeito: string | null = null
  const minutos = (i: Instante) => i.hora * 60 + i.minuto

  function disparar(dia: string) {
    diaFeito = dia
    let p: Promise<void>
    try {
      p = Promise.resolve(executar())
    } catch (erro) {
      p = Promise.reject(erro)
    }
    p.catch((erro) => {
      try {
        opcoes.aoErro?.(erro)
      } catch {
        // nada escapa para o temporizador
      }
    })
  }

  function armar() {
    if (parado) return
    const i = relogio.agora()
    const agoraMs = (minutos(i) * 60 + i.segundo) * 1000
    const ms = minutos(i) < ALVO_MIN ? ALVO_MIN * 60_000 - agoraMs : 24 * 3_600_000 - agoraMs + ALVO_MIN * 60_000
    h = relogio.esperar(Math.max(1000, Math.min(ms, ESPERA_MAXIMA_MS)), tique)
  }

  function tique() {
    h = null
    if (parado) return
    const i = relogio.agora()
    if (minutos(i) >= ALVO_MIN && diaFeito !== i.data) disparar(i.data)
    armar()
  }

  const i = relogio.agora()
  if (minutos(i) >= ALVO_MIN) {
    let ultimo: Carimbo | null = null
    try {
      ultimo = opcoes.ultimoBackup?.() ?? null
    } catch {
      ultimo = null
    }
    if (ultimo && ultimo.startsWith(i.data)) diaFeito = i.data
    else disparar(i.data)
  }
  armar()
  return {
    parar() {
      parado = true
      if (h !== null) relogio.cancelar(h)
      h = null
    }
  }
}

/** Um pedido durante uma execução em andamento recebe a mesma promessa (nunca dois backups ao mesmo tempo). */
export function umaDeCadaVez<T>(fn: () => Promise<T>): () => Promise<T> {
  let atual: Promise<T> | null = null
  return () => {
    if (atual) return atual
    let p: Promise<T>
    try {
      p = Promise.resolve(fn())
    } catch (erro) {
      p = Promise.reject(erro)
    }
    const q: Promise<T> = p.finally(() => {
      if (atual === q) atual = null
    })
    atual = q
    return q
  }
}

/** Fila: uma tarefa por vez, na ordem (backup e restauração nunca se cruzam). */
export function criarFila() {
  let ultimo: Promise<unknown> = Promise.resolve()
  return {
    executar<T>(fn: () => Promise<T>): Promise<T> {
      const p = ultimo.then(fn, fn)
      ultimo = p.catch(() => undefined)
      return p
    }
  }
}

export type DesfechoLimite = 'concluido' | 'falhou' | 'tempo_esgotado'

export function comLimite(p: Promise<unknown>, ms: number, relogio: Pick<Relogio, 'esperar' | 'cancelar'>): Promise<DesfechoLimite> {
  return new Promise((res) => {
    let feito = false
    const h = relogio.esperar(ms, () => {
      if (feito) return
      feito = true
      res('tempo_esgotado')
    })
    const fim = (d: DesfechoLimite) => () => {
      if (feito) return
      feito = true
      relogio.cancelar(h)
      res(d)
    }
    p.then(fim('concluido'), fim('falhou'))
  })
}

/**
 * Lógica do before-quit, sem Electron: no primeiro pedido segura a saída, faz o backup com limite de tempo
 * e chama `sair`; pedidos durante o backup continuam segurando; depois disso a saída passa direto.
 */
export function criarSaidaComBackup(o: {
  backup: () => Promise<unknown>
  sair: () => void
  deveFazer: () => boolean
  relogio: Pick<Relogio, 'esperar' | 'cancelar'>
  limiteMs: number
  /** chamado quando o backup começa (index.ts mostra o aviso "Fazendo backup antes de fechar…") */
  aoComecar?: () => void
  aoTerminar?: (d: DesfechoLimite) => void
}): (evento: { preventDefault(): void }) => void {
  let estado: 'livre' | 'fazendo' | 'pronto' = 'livre'
  return (evento) => {
    if (estado === 'pronto') return
    if (estado === 'fazendo') {
      evento.preventDefault()
      return
    }
    if (!o.deveFazer()) return
    evento.preventDefault()
    estado = 'fazendo'
    try {
      o.aoComecar?.()
    } catch {
      // o aviso é só informativo
    }
    let p: Promise<unknown>
    try {
      p = Promise.resolve(o.backup())
    } catch (erro) {
      p = Promise.reject(erro)
    }
    void comLimite(p, o.limiteMs, o.relogio).then((d) => {
      try {
        o.aoTerminar?.(d)
      } catch {
        // ignora
      }
      estado = 'pronto'
      o.sair()
    })
  }
}
