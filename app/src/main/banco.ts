import { existsSync, statSync } from 'node:fs'
import Database from 'better-sqlite3-multiple-ciphers'
import inicial from './migracoes/001_inicial.sql?raw'
import saude from './migracoes/002_saude.sql?raw'
import registro from './migracoes/003_registro.sql?raw'

export type Db = Database.Database

export class BancoIlegivel extends Error {
  constructor(causa?: unknown) {
    super('Não foi possível abrir os dados. Use "Restaurar de um backup" nesta tela.', { cause: causa })
    this.name = 'BancoIlegivel'
    Object.setPrototypeOf(this, BancoIlegivel.prototype)
  }
}

// Índice = versão resultante em PRAGMA user_version.
// Regras: só acrescentar (ALTER TABLE ADD COLUMN, CREATE ...); nunca recriar nem apagar tabela com dados.
const MIGRACOES: string[] = [inicial, saude, registro]

/** Versão do banco que este programa usa (PRAGMA user_version depois de migrar). */
export const VERSAO_ATUAL = MIGRACOES.length

export type OpcoesBanco = {
  /** Só na primeira execução: cria o arquivo. Sem isso, só abre banco existente. */
  criar?: boolean
}

export function abrirBanco(caminho: string, chaveMestra: Buffer, opcoes: OpcoesBanco = {}): Db {
  if (chaveMestra.length !== 32) throw new Error('A chave mestra deve ter 32 bytes.')
  const existe = existsSync(caminho)
  const tamanho = existe ? statSync(caminho).size : 0
  if (opcoes.criar) {
    if (tamanho > 0) throw new Error('Já existem dados neste local; não é possível criar um banco novo por cima.')
  } else if (tamanho === 0) {
    // ausente ou vazio: nunca tratar como banco novo (iria esconder a perda dos dados)
    throw new BancoIlegivel(new Error(existe ? 'arquivo vazio' : 'arquivo ausente'))
  }
  let db: Db | undefined
  try {
    db = new Database(caminho, { fileMustExist: !opcoes.criar })
    db.pragma(`key = "x'${chaveMestra.toString('hex')}'"`)
    // Leitura que força a descriptografia da primeira página; falha se a chave
    // estiver errada ou o arquivo corrompido. Não escreve nada no arquivo.
    db.prepare('SELECT count(*) FROM sqlite_master').get()
    db.pragma('foreign_keys = ON')
    return db
  } catch (erro) {
    try {
      db?.close()
    } catch {
      // ignora: o que importa é sinalizar o banco ilegível
    }
    throw new BancoIlegivel(erro)
  }
}

export interface OpcoesMigrar {
  /**
   * Chamado antes de mexer num banco que já existe (versão 1 ou mais) e precisa atualizar: deve gravar e conferir uma
   * cópia de segurança. Se lançar, nada é migrado (o erro sobe). Banco novo (versão 0) não chama.
   */
  antes?: (de: number, para: number) => void
}

/** Aplica as migrações que faltam numa só transação; idempotente pelo user_version. */
export function migrar(db: Db, opcoes: OpcoesMigrar = {}): void {
  const atual = db.pragma('user_version', { simple: true }) as number
  if (atual > MIGRACOES.length) throw new Error('Os dados foram criados por uma versão mais nova do programa.')
  if (atual === MIGRACOES.length) return
  if (atual > 0) opcoes.antes?.(atual, MIGRACOES.length)
  db.transaction(() => {
    for (let v = atual; v < MIGRACOES.length; v++) db.exec(MIGRACOES[v])
    db.pragma(`user_version = ${MIGRACOES.length}`)
  })()
}
