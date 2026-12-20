import Database from 'better-sqlite3-multiple-ciphers'
import inicial from './migracoes/001_inicial.sql?raw'

export type Db = Database.Database

export class BancoIlegivel extends Error {
  constructor(mensagem = 'Não foi possível abrir os dados. Restaure um backup em Configurações.') {
    super(mensagem)
    this.name = 'BancoIlegivel'
    Object.setPrototypeOf(this, BancoIlegivel.prototype)
  }
}

// Índice = versão resultante em PRAGMA user_version.
const MIGRACOES: string[] = [inicial]

export function abrirBanco(caminho: string, chaveMestra: Buffer): Db {
  if (chaveMestra.length !== 32) throw new Error('A chave mestra deve ter 32 bytes.')
  let db: Db | undefined
  try {
    db = new Database(caminho)
    db.pragma(`key = "x'${chaveMestra.toString('hex')}'"`)
    // Leitura que força a descriptografia da primeira página; falha se a chave
    // estiver errada ou o arquivo corrompido. Não escreve nada no arquivo.
    db.prepare('SELECT count(*) FROM sqlite_master').get()
    db.pragma('user_version', { simple: true })
    db.pragma('foreign_keys = ON')
    return db
  } catch {
    try {
      db?.close()
    } catch {
      // ignora: o que importa é sinalizar o banco ilegível
    }
    throw new BancoIlegivel()
  }
}

export function migrar(db: Db): void {
  const atual = db.pragma('user_version', { simple: true }) as number
  if (atual >= MIGRACOES.length) return
  db.transaction(() => {
    for (let v = atual; v < MIGRACOES.length; v++) db.exec(MIGRACOES[v])
    db.pragma(`user_version = ${MIGRACOES.length}`)
  })()
}
