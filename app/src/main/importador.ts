import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, readdirSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import type { Db } from './banco'
import { anexarPdf, caminhoDoDocumento } from './arquivos'
import { CONTATO_PROVISORIO } from '@/shared/campos'
import { criarCliente } from './repos/clientes'
import { listarDocumentos } from './repos/documentos'
import { dataISOValida, hojeISO } from '@/shared/data'
import { pastaExternaPermitida } from './backup'
import { nomeNormalizado } from '@/shared/dominio'
import type { PdfParaImportar, PlanoImportacao, ResultadoImportacao } from '@/shared/tipos'

/** Quantos níveis de subpasta dentro da pasta de cada cliente (a pasta do cliente é o nível 0). */
const PROFUNDIDADE_MAXIMA = 6

/** Contato provisório: o cadastro exige telefone ou e-mail e as pastas antigas não têm nenhum. */
export { CONTATO_PROVISORIO }
const OBS_IMPORTADO = 'Importado das pastas antigas. Falta preencher o telefone ou e-mail.'

const ehPdf = (c: string) => extname(c).toLowerCase() === '.pdf'

/** Limites de segurança: pasta errada (ex.: o disco C:\ inteiro) não pode travar o programa. */
export interface LimitesImportacao {
  maxClientes: number
  maxPdfs: number
  /** entradas lidas no total (pastas, PDFs e outros arquivos) */
  maxItens: number
}
export const LIMITES_PADRAO: LimitesImportacao = { maxClientes: 500, maxPdfs: 10_000, maxItens: 100_000 }

const milhar = (n: number) => n.toLocaleString('pt-BR')

class PlanoGrandeDemais extends Error {}

/** Mesma normalização de pastaExternaPermitida (Windows não diferencia maiúsculas). */
const normalizarPasta = (p: string) => resolve(p).replace(/[\\/]+$/, '').toLowerCase()

interface Contagem {
  limites: LimitesImportacao
  pdfs: number
  itens: number
}

function grandeDemais(l: LimitesImportacao): PlanoGrandeDemais {
  return new PlanoGrandeDemais(
    `As pastas escolhidas têm mais de ${milhar(l.maxClientes)} clientes ou ${milhar(l.maxPdfs)} PDFs. ` +
      'Confira se escolheu as pastas certas (Orçamentos e Boletos).'
  )
}

function contarItem(ct: Contagem): void {
  if (++ct.itens > ct.limites.maxItens) throw grandeDemais(ct.limites)
}

/** Lista uma pasta em ordem estável; null se não der para ler. */
function ler(dir: string) {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  } catch {
    return null
  }
}

function coletar(
  dir: string, nivel: number, tipo: PdfParaImportar['tipo'], pdfs: PdfParaImportar[], ignorados: string[], ct: Contagem
): void {
  const itens = ler(dir)
  if (!itens) {
    ignorados.push(dir)
    return
  }
  for (const e of itens) {
    contarItem(ct)
    const c = join(dir, e.name)
    if (e.isSymbolicLink()) ignorados.push(c)
    else if (e.isDirectory()) {
      if (nivel >= PROFUNDIDADE_MAXIMA) ignorados.push(c)
      else coletar(c, nivel + 1, tipo, pdfs, ignorados, ct)
    } else if (e.isFile() && ehPdf(c)) {
      if (++ct.pdfs > ct.limites.maxPdfs) throw grandeDemais(ct.limites)
      pdfs.push({ origem: c, tipo })
    } else ignorados.push(c)
  }
}

/**
 * Lê as pastas antigas (só leitura) e monta o plano: uma pasta por cliente, em Orçamentos e em Boletos.
 * A mesma pessoa nas duas pastas vira um cliente só (sem diferenciar acento e caixa); vale a grafia da primeira
 * pasta em que o nome aparece (Orçamentos primeiro).
 */
export function analisarPastas(
  o: { pastaOrcamentos: string; pastaBoletos: string },
  limites: Partial<LimitesImportacao> = {}
): PlanoImportacao {
  const ct: Contagem = { limites: { ...LIMITES_PADRAO, ...limites }, pdfs: 0, itens: 0 }
  const porChave = new Map<string, PlanoImportacao['clientes'][number]>()
  const ignorados: string[] = []
  const pastas: [string, PdfParaImportar['tipo']][] = [[o.pastaOrcamentos, 'cotacao'], [o.pastaBoletos, 'boleto']]
  for (const [raiz, tipo] of pastas) {
    const itens = ler(raiz)
    if (!itens) {
      ignorados.push(raiz)
      continue
    }
    for (const e of itens) {
      contarItem(ct)
      const c = join(raiz, e.name)
      const chave = nomeNormalizado(e.name)
      if (e.isSymbolicLink() || !e.isDirectory() || !chave) {
        ignorados.push(c) // atalho, arquivo solto na raiz (sem pasta de cliente) ou nome vazio
        continue
      }
      let cli = porChave.get(chave)
      if (!cli) {
        if (porChave.size >= ct.limites.maxClientes) throw grandeDemais(ct.limites)
        cli = { nome: e.name.trim().replace(/\s+/g, ' '), pdfs: [] }
        porChave.set(chave, cli)
      }
      coletar(c, 0, tipo, cli.pdfs, ignorados, ct)
    }
  }
  return { clientes: [...porChave.values()], ignorados }
}

function hashArquivo(caminho: string): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const h = createHash('sha256')
    createReadStream(caminho).on('data', (d) => h.update(d)).on('end', () => resolver(h.digest('hex'))).on('error', rejeitar)
  })
}

const mensagem = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Erro desconhecido.')

const MOTIVOS_SISTEMA: Record<string, string> = {
  EBUSY: 'O arquivo está aberto em outro programa. Feche-o e importe de novo.',
  EPERM: 'Sem permissão para ler ou copiar o arquivo.',
  EACCES: 'Sem permissão para ler ou copiar o arquivo.',
  ENOENT: 'O arquivo não foi encontrado (foi movido ou apagado?).'
}

/** Texto curto em português para a lista de falhas (erros do sistema vêm em inglês, com caminho). */
export function motivoFalha(e: unknown): string {
  const codigo = (e as { code?: unknown } | null)?.code
  if (typeof codigo === 'string' && Object.hasOwn(MOTIVOS_SISTEMA, codigo)) return MOTIVOS_SISTEMA[codigo]
  if (typeof codigo === 'string') return 'Não foi possível copiar o arquivo.'
  return mensagem(e)
}

/** Data do documento = data de modificação do arquivo (local); se for inválida ou absurda, hoje. */
export function dataDoArquivo(mtime: Date): string {
  const d = hojeISO(mtime)
  return dataISOValida(d) ? d : hojeISO()
}

function planoValido(p: unknown): p is PlanoImportacao {
  if (!p || typeof p !== 'object') return false
  const { clientes, ignorados } = p as PlanoImportacao
  return (
    Array.isArray(clientes) && Array.isArray(ignorados) &&
    clientes.every(
      (c) =>
        c && typeof c.nome === 'string' && c.nome.trim() !== '' && Array.isArray(c.pdfs) &&
        c.pdfs.every((x) => x && typeof x.origem === 'string' && (x.tipo === 'cotacao' || x.tipo === 'boleto'))
    )
  )
}

/**
 * Copia os PDFs do plano para as pastas dos clientes (os originais nunca são movidos nem alterados).
 * - Cliente que já existe (mesmo nome sem acento/caixa; se houver vários, o mais antigo) recebe só os PDFs novos.
 * - Cliente com esse nome só na Lixeira não é recriado nem restaurado: vai para `naLixeira`.
 * - PDF de conteúdo igual a um que o cliente já tem (SHA-256) não é copiado de novo: conta em `repetidos`.
 * - Falha em um PDF (ou cliente) não para os outros: vai para `falhas`.
 * Data do documento = data de modificação do arquivo (hora local); seguradora fica em branco (o nome do arquivo usa "SemSeguradora").
 */
export async function executarImportacao(db: Db, raizClientes: string, plano: PlanoImportacao): Promise<ResultadoImportacao> {
  if (!planoValido(plano)) throw new Error('O plano de importação é inválido. Confira as pastas de novo.')
  const r: ResultadoImportacao = { clientes: 0, pdfs: 0, repetidos: 0, naLixeira: [], falhas: [] }
  const existentes = new Map<string, { id: number; apagado: boolean }>()
  const linhas = db.prepare('SELECT id, nome, apagado_em FROM clientes ORDER BY id').all() as {
    id: number; nome: string; apagado_em: string | null
  }[]
  for (const l of linhas) {
    const k = nomeNormalizado(l.nome)
    const atual = existentes.get(k)
    // um cliente ativo vale mais que um da Lixeira; entre iguais, o mais antigo
    if (!atual || (atual.apagado && l.apagado_em === null)) existentes.set(k, { id: l.id, apagado: l.apagado_em !== null })
  }

  for (const c of plano.clientes) {
    const k = nomeNormalizado(c.nome)
    let id: number
    const achado = existentes.get(k)
    if (achado?.apagado) {
      if (!r.naLixeira.includes(c.nome)) r.naLixeira.push(c.nome)
      continue
    }
    if (achado) id = achado.id
    else {
      try {
        id = criarCliente(
          db, { tipo: 'pessoa', nome: c.nome, telefone: CONTATO_PROVISORIO, observacao: OBS_IMPORTADO }, hojeISO(), { importacao: true }
        ).id
        existentes.set(k, { id, apagado: false })
        r.clientes++
      } catch (e) {
        for (const p of c.pdfs) r.falhas.push({ origem: p.origem, motivo: `Não foi possível criar o cliente: ${mensagem(e)}` })
        continue
      }
    }

    // conteúdo já anexado a este cliente
    const hashes = new Set<string>()
    for (const d of listarDocumentos(db, id)) {
      try {
        hashes.add(await hashArquivo(caminhoDoDocumento(raizClientes, d.caminhoRelativo)))
      } catch {
        // arquivo sumiu da pasta: não serve para comparar
      }
    }
    for (const p of c.pdfs) {
      try {
        const h = await hashArquivo(p.origem)
        if (hashes.has(h)) {
          r.repetidos++
          continue
        }
        const info = statSync(p.origem)
        await anexarPdf(db, raizClientes, {
          clienteId: id, origem: p.origem, tipo: p.tipo, data: dataDoArquivo(info.mtime), seguradora: ''
        })
        hashes.add(h)
        r.pdfs++
      } catch (e) {
        r.falhas.push({ origem: p.origem, motivo: motivoFalha(e) })
      }
    }
  }
  return r
}

export interface SessaoImportacao {
  definirPasta(qual: 'orcamentos' | 'boletos', caminho: string): void
  analisar(): Promise<{ token: string; plano: PlanoImportacao }>
  executar(token: string): Promise<ResultadoImportacao>
}

/**
 * Estado do assistente no main: as pastas vêm só da caixa de diálogo, o plano fica guardado aqui e o renderer
 * só devolve um código de uso único. Na hora de executar, as pastas são lidas de novo e precisam dar o mesmo
 * plano que foi conferido; senão, nada é copiado.
 */
export function criarSessaoImportacao(o: {
  db: () => Db
  raizClientes: string
  /** Backup feito logo antes de copiar (no main: backup.fazerAgora). Sem a cópia local conferida, nada é importado. */
  antesDeImportar?: () => Promise<{ local: boolean }>
  limites?: Partial<LimitesImportacao>
}): SessaoImportacao {
  const pastas: { orcamentos?: string; boletos?: string } = {}
  let conferido: { token: string; assinatura: string } | null = null
  let executando = false
  // C:\Rassan (Dados, Clientes, Backups): as pastas antigas não podem ficar dentro nem acima dela
  const raizPrograma = dirname(o.raizClientes)
  const exigirPastas = () => {
    if (!pastas.orcamentos || !pastas.boletos) throw new Error('Escolha as duas pastas (Orçamentos e Boletos) primeiro.')
    validarPar(pastas.orcamentos, pastas.boletos)
    return { pastaOrcamentos: pastas.orcamentos, pastaBoletos: pastas.boletos }
  }
  function validarPar(a: string, b: string): void {
    if (normalizarPasta(a) === normalizarPasta(b)) throw new Error('Escolha pastas diferentes para Orçamentos e Boletos.')
    if (!pastaExternaPermitida(a, [b])) {
      throw new Error('Uma pasta não pode ficar dentro da outra. Escolha as pastas Orçamentos e Boletos separadas.')
    }
  }
  function validarPasta(caminho: string): void {
    if (typeof caminho !== 'string' || !pastaExternaPermitida(caminho, [raizPrograma])) {
      throw new Error('Esta pasta é do próprio programa (C:\\Rassan) ou contém as pastas dele. Escolha as pastas antigas.')
    }
  }
  return {
    definirPasta(qual, caminho) {
      const outra = qual === 'orcamentos' ? pastas.boletos : pastas.orcamentos
      if (outra && typeof caminho === 'string') validarPar(caminho, outra)
      validarPasta(caminho)
      pastas[qual] = caminho
      conferido = null
    },
    async analisar() {
      const plano = analisarPastas(exigirPastas(), o.limites)
      const token = randomBytes(16).toString('hex')
      conferido = { token, assinatura: JSON.stringify(plano) }
      return { token, plano }
    },
    async executar(token) {
      if (executando) throw new Error('A importação já está em andamento.')
      if (!conferido || conferido.token !== token) throw new Error('Confira a lista antes de importar.')
      const { assinatura } = conferido
      conferido = null // uso único
      const plano = analisarPastas(exigirPastas(), o.limites)
      if (JSON.stringify(plano) !== assinatura) throw new Error('As pastas mudaram desde a conferência. Confira a lista de novo.')
      executando = true
      try {
        if (o.antesDeImportar) {
          let feito = false
          try {
            feito = (await o.antesDeImportar()).local === true
          } catch {
            feito = false
          }
          if (!feito) throw new Error('Não foi possível fazer o backup antes de importar. Nada foi copiado.')
        }
        return await executarImportacao(o.db(), o.raizClientes, plano)
      } finally {
        executando = false
      }
    }
  }
}
