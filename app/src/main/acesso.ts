import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import type {
  ResultadoEntrada,
  ResultadoEntradaCodigo,
  ResultadoTrocaSenha
} from '@/shared/api'
import { SENHA_MINIMA } from '@/shared/api'
import { abrirBanco, BancoIlegivel, migrar, type Db } from './banco'
import {
  abrirComCodigo,
  abrirComSenha,
  ArquivoChavesInvalido,
  CodigoIncorreto,
  criarChaves,
  SenhaIncorreta,
  trocarSenha as reembrulharSenha,
  type ArquivoChaves
} from './cripto'
import { copiarAntesDaMigracao, CopiaAntesDaMigracaoFalhou } from './backup'
import { NOME_BANCO, NOME_CHAVES } from './config'
import { esvaziarVencidos } from './repos/lixeira'
import { agoraLocal, hojeISO } from '@/shared/data'

/** chaves.json não existe (diferente de existir e estar estragado). */
class ChavesAusentes extends Error {}

function lerChaves(caminho: string): ArquivoChaves {
  let bruto: string
  try {
    bruto = readFileSync(caminho, 'utf8')
  } catch (erro) {
    if ((erro as { code?: unknown })?.code === 'ENOENT') throw new ChavesAusentes()
    throw new ArquivoChavesInvalido()
  }
  try {
    return JSON.parse(bruto) as ArquivoChaves
  } catch {
    throw new ArquivoChavesInvalido()
  }
}

/** Grava em arquivo temporário, força para o disco e renomeia: o arquivo antigo nunca fica pela metade. */
function gravarAtomico(caminho: string, conteudo: string): void {
  const temp = `${caminho}.tmp`
  const fd = openSync(temp, 'w')
  try {
    writeSync(fd, conteudo)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(temp, caminho)
}

function senhaValida(senha: string): boolean {
  return typeof senha === 'string' && senha.length >= SENHA_MINIMA
}

export interface OpcoesAcesso {
  /** onde fica a cópia de segurança feita antes de atualizar um banco antigo; padrão: pasta Backups ao lado de Dados */
  pastaBackups?: string
  /** AAAA-MM-DDTHH:MM local (carimbo da cópia antes da migração) */
  agora?: () => string
}

/**
 * Fluxo de acesso (primeira abertura, login, recuperação). Não depende do Electron:
 * `raizDados` é a pasta do banco e das chaves. O Db aberto fica aqui, no processo main.
 */
export function criarServicoAcesso(raizDados: string, opcoes: OpcoesAcesso = {}) {
  const pastaBackups = opcoes.pastaBackups ?? join(dirname(raizDados), 'Backups')
  const agora = opcoes.agora ?? (() => agoraLocal())
  const caminhoChaves = join(raizDados, NOME_CHAVES)
  const caminhoBanco = join(raizDados, NOME_BANCO)
  let db: Db | null = null
  // chave mestra do banco aberto (já está na memória do SQLite); serve para conferir backups e restaurar
  let chave: Buffer | null = null

  function fechar(): void {
    try {
      db?.close()
    } catch {
      // já fechado
    }
    db = null
    chave = null
  }

  /**
   * Abre (nunca cria) o banco existente. Banco de versão antiga: antes de atualizar, grava e confere uma cópia em
   * Backups\antes-da-migracao-…; se essa cópia falhar, não migra e não entra ('atualizacao_falhou').
   */
  function abrirExistente(chave_: Buffer): 'ok' | 'banco_ilegivel' | 'atualizacao_falhou' {
    fechar()
    let aberto: Db | undefined
    try {
      aberto = abrirBanco(caminhoBanco, chave_)
    } catch {
      return 'banco_ilegivel'
    }
    try {
      const db_ = aberto
      try {
        migrar(db_, {
          antes: (de, para) => {
            copiarAntesDaMigracao({ db: db_, chaveMestra: chave_, raizDados, pastaBackups, agora: agora(), de, para })
          }
        })
      } catch (erro) {
        db_.close()
        return erro instanceof CopiaAntesDaMigracaoFalhou ? 'atualizacao_falhou' : 'banco_ilegivel'
      }
      db = aberto
      chave = Buffer.from(chave_)
      // Início do programa (só aqui, nunca em temporizador): remove da Lixeira quem passou de 90 dias.
      // Uma falha na limpeza não pode impedir a entrada.
      try {
        esvaziarVencidos(aberto, hojeISO())
      } catch {
        // tenta de novo na próxima abertura
      }
      return 'ok'
    } catch {
      try {
        aberto?.close()
      } catch {
        // ignora
      }
      return 'banco_ilegivel'
    }
  }

  async function estadoInicial(): Promise<'primeiro_acesso' | 'bloqueado'> {
    return !existsSync(caminhoChaves) && !existsSync(caminhoBanco) ? 'primeiro_acesso' : 'bloqueado'
  }

  async function criarAcesso(senha: string): Promise<{ codigoRecuperacao: string }> {
    if (!senhaValida(senha)) throw new Error(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`)
    if (existsSync(caminhoChaves) || existsSync(caminhoBanco)) {
      throw new Error('Já existem dados neste computador; não é possível criar um acesso novo por cima.')
    }
    mkdirSync(raizDados, { recursive: true })
    const { chaveMestra, arquivo, codigoRecuperacao } = criarChaves(senha)
    try {
      gravarAtomico(caminhoChaves, JSON.stringify(arquivo, null, 2))
      const novo = abrirBanco(caminhoBanco, chaveMestra, { criar: true })
      try {
        migrar(novo)
      } catch (erro) {
        novo.close()
        throw erro
      }
      fechar()
      db = novo
      chave = Buffer.from(chaveMestra)
    } catch (erro) {
      // Nada de real existe ainda: desfaz o que foi criado para não deixar meio acesso.
      fechar()
      for (const c of [caminhoChaves, `${caminhoChaves}.tmp`, caminhoBanco]) rmSync(c, { force: true })
      throw erro
    }
    return { codigoRecuperacao }
  }

  async function entrar(senha: string): Promise<ResultadoEntrada> {
    let chave: Buffer
    try {
      chave = abrirComSenha(lerChaves(caminhoChaves), senha)
    } catch (erro) {
      if (erro instanceof SenhaIncorreta) return { ok: false, motivo: 'senha_incorreta' }
      if (erro instanceof ChavesAusentes) return { ok: false, motivo: 'chaves_ausentes' }
      if (erro instanceof ArquivoChavesInvalido) return { ok: false, motivo: 'chaves_invalidas' }
      throw erro
    }
    const r = abrirExistente(chave)
    return r === 'ok' ? { ok: true } : { ok: false, motivo: r }
  }

  async function entrarComCodigo(codigo: string, novaSenha: string): Promise<ResultadoEntradaCodigo> {
    if (!senhaValida(novaSenha)) return { ok: false, motivo: 'senha_curta' }
    let arquivo: ArquivoChaves
    let chave: Buffer
    try {
      arquivo = lerChaves(caminhoChaves)
      chave = abrirComCodigo(arquivo, codigo)
    } catch (erro) {
      if (erro instanceof CodigoIncorreto) return { ok: false, motivo: 'codigo_incorreto' }
      if (erro instanceof ChavesAusentes) return { ok: false, motivo: 'chaves_ausentes' }
      if (erro instanceof ArquivoChavesInvalido) return { ok: false, motivo: 'chaves_invalidas' }
      throw erro
    }
    // Só troca a senha depois de confirmar que o banco abre com esta chave.
    const r = abrirExistente(chave)
    if (r !== 'ok') return { ok: false, motivo: r }
    gravarAtomico(caminhoChaves, JSON.stringify(reembrulharSenha(arquivo, chave, novaSenha), null, 2))
    return { ok: true }
  }

  async function trocarSenha(atual: string, nova: string): Promise<ResultadoTrocaSenha> {
    if (!senhaValida(nova)) return { ok: false, motivo: 'senha_curta' }
    try {
      const arquivo = lerChaves(caminhoChaves)
      const chave = abrirComSenha(arquivo, atual)
      gravarAtomico(caminhoChaves, JSON.stringify(reembrulharSenha(arquivo, chave, nova), null, 2))
      return { ok: true }
    } catch (erro) {
      if (erro instanceof SenhaIncorreta) return { ok: false, motivo: 'senha_incorreta' }
      if (erro instanceof ChavesAusentes) return { ok: false, motivo: 'chaves_ausentes' }
      if (erro instanceof ArquivoChavesInvalido) return { ok: false, motivo: 'chaves_invalidas' }
      throw erro
    }
  }

  return {
    estadoInicial,
    criarAcesso,
    entrar,
    entrarComCodigo,
    trocarSenha,
    fechar,
    aberto: () => db !== null,
    /** Cópia da chave mestra do banco aberto (para conferir e restaurar backups). */
    obterChave: (): Buffer => {
      if (!db || !chave) throw new Error('O banco está fechado.')
      return Buffer.from(chave)
    },
    /**
     * Fecha o banco e roda `tarefa` (restauração). Se a tarefa falhar, reabre o mesmo banco com a mesma chave;
     * se der certo, deixa fechado (o programa reinicia em seguida).
     */
    comBancoFechado: async <T>(tarefa: (chave: Buffer) => Promise<T>): Promise<T> => {
      if (!db || !chave) throw new Error('O banco está fechado.')
      const k = Buffer.from(chave)
      fechar()
      try {
        return await tarefa(Buffer.from(k))
      } catch (erro) {
        abrirExistente(k)
        throw erro
      }
    },
    /** Para as próximas tarefas (repositórios) no processo main. */
    obterDb: (): Db => {
      if (!db) throw new Error('O banco está fechado.')
      return db
    }
  }
}

export type ServicoAcesso = ReturnType<typeof criarServicoAcesso>
