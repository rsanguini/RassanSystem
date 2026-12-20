import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type {
  EstadoBackup, FalhaBackup, ItemBackup, ListaSemBanco, ResultadoBackup, ResultadoRestaurarSemBanco, SegredoAcesso
} from '@/shared/api'
import { abrirComCodigo, abrirComSenha, ArquivoChavesInvalido, CodigoIncorreto, SenhaIncorreta, type ArquivoChaves } from './cripto'
import { NOME_CHAVES } from './config'
import { lerCarimboBanco } from '@/shared/retencao'
import type { ServicoAcesso } from './acesso'
import {
  agendarBackups, criarFila, criarSaidaComBackup, estadoBackup, executarBackup, gravarConfigBackup, lerConfigBackup,
  listarBackups, pastaExternaPermitida, resolverBackup, restaurar, umaDeCadaVez, type DesfechoLimite, type IoBackup,
  type Relogio
} from './backup'

/** Tempo máximo que o fechamento do programa espera pelo backup final. */
export const LIMITE_BACKUP_AO_SAIR_MS = 60_000

/**
 * Junta backup, configuração, agendamento e restauração para o processo main, sem Electron
 * (caixas de diálogo e reinício ficam em ipc.ts/index.ts). Backup e restauração passam por uma fila única.
 */
export function criarServicoBackup(o: {
  acesso: ServicoAcesso
  raizDados: string
  raizClientes: string
  pastaBackups: string
  /** AAAA-MM-DDTHH:MM local */
  agora: () => string
  io?: IoBackup
}) {
  const fila = criarFila()
  const pastas = () => ({ pastaBackups: o.pastaBackups, pastaExterna: lerConfigBackup(o.raizDados).pastaExterna ?? null })
  // última falha do backup automático (só em memória: some ao reiniciar ou quando um backup dá certo)
  let ultimaFalha: FalhaBackup | null = null

  /** Canais de backup só funcionam depois de entrar (banco aberto). */
  function exigirAberto(): void {
    if (!o.acesso.aberto()) throw new Error('Entre no programa primeiro.')
  }

  /** Canais da tela de entrada só funcionam com o banco fechado. */
  function exigirFechado(): void {
    if (o.acesso.aberto()) throw new Error('O programa já está aberto. Use Configurações → Restaurar de um backup.')
  }

  async function backupAgora(): Promise<ResultadoBackup> {
    if (!o.acesso.aberto()) throw new Error('Entre no programa para fazer o backup.')
    const cfg = lerConfigBackup(o.raizDados)
    const r = await executarBackup({
      db: o.acesso.obterDb(),
      chaveMestra: o.acesso.obterChave(),
      raizDados: o.raizDados,
      raizClientes: o.raizClientes,
      pastaBackups: o.pastaBackups,
      pastaExterna: cfg.pastaExterna,
      agora: o.agora(),
      io: o.io
    })
    if (r.local) ultimaFalha = null
    if (r.externo) {
      try {
        gravarConfigBackup(o.raizDados, { ...lerConfigBackup(o.raizDados), ultimoExterno: lerCarimboBanco(r.arquivo) ?? undefined })
      } catch {
        // só serve para o aviso quando o disco estiver desconectado
      }
    }
    return r
  }

  const fazerAgora = umaDeCadaVez(() => fila.executar(backupAgora))

  /** Usado pelo agendamento e ao fechar: registra a falha para o aviso no Início e em Configurações. Nunca lança. */
  async function executarAutomatico(): Promise<void> {
    const quando = o.agora()
    try {
      const r = await fazerAgora()
      if (!r.local) ultimaFalha = { mensagem: 'A cópia do banco neste computador não foi feita.', quando }
    } catch (erro) {
      ultimaFalha = { mensagem: erro instanceof Error ? erro.message : 'O backup falhou.', quando }
    }
  }

  function estadoInterno(): EstadoBackup {
    const cfg = lerConfigBackup(o.raizDados)
    const agora = o.agora()
    return estadoBackup({
      pastaBackups: o.pastaBackups,
      pastaExterna: cfg.pastaExterna,
      hoje: agora.slice(0, 10),
      agora,
      ultimoExternoConhecido: cfg.ultimoExterno,
      ultimaFalha
    })
  }

  function estado(): EstadoBackup {
    exigirAberto()
    return estadoInterno()
  }

  /** Grava a pasta escolhida na caixa de diálogo do main. false se não existir ou estiver dentro das pastas do programa. */
  function definirPastaExterna(pasta: string): boolean {
    exigirAberto()
    try {
      if (!statSync(pasta).isDirectory()) return false
    } catch {
      return false
    }
    if (!pastaExternaPermitida(pasta, [o.raizDados, o.raizClientes, o.pastaBackups])) return false
    const { ultimoExterno: _antigo, ...resto } = lerConfigBackup(o.raizDados)
    gravarConfigBackup(o.raizDados, { ...resto, pastaExterna: pasta })
    return true
  }

  function removerPastaExterna(): EstadoBackup {
    exigirAberto()
    const { pastaExterna: _p, ultimoExterno: _u, ...resto } = lerConfigBackup(o.raizDados)
    gravarConfigBackup(o.raizDados, resto)
    return estado()
  }

  const listar = (): ItemBackup[] => {
    exigirAberto()
    return listarBackups(pastas())
  }

  // ---- tela de entrada: banco ausente ou estragado ----

  const caminhoChaves = join(o.raizDados, NOME_CHAVES)

  /** chaves.json existe e é um JSON legível (a validação completa acontece ao desbloquear). */
  function lerChavesAtuais(): ArquivoChaves | null {
    try {
      return JSON.parse(readFileSync(caminhoChaves, 'utf8')) as ArquivoChaves
    } catch {
      return null
    }
  }

  function chavesUsaveis(): boolean {
    const a = lerChavesAtuais()
    return !!a && typeof a === 'object' && (a as { versao?: unknown }).versao === 1
  }

  /** Backups que dá para restaurar agora. Sem chaves.json usável, só os conjuntos que têm a cópia das chaves. */
  function listarSemBanco(): ListaSemBanco {
    exigirFechado()
    const temChaves = chavesUsaveis()
    const p = pastas()
    let itens = listarBackups(p)
    if (!temChaves) {
      itens = itens.filter((i) => {
        try {
          return resolverBackup(i.id, p).chaves !== null
        } catch {
          return false
        }
      })
    }
    return { temChaves, itens }
  }

  function desembrulhar(arquivo: ArquivoChaves, s: SegredoAcesso): Buffer {
    return s.tipo === 'senha' ? abrirComSenha(arquivo, s.valor) : abrirComCodigo(arquivo, s.valor)
  }

  /**
   * Desbloqueia a chave mestra com a senha ou o código (pelo chaves.json atual ou, se ele faltar ou estiver estragado,
   * pela cópia de chaves do conjunto) e restaura. Senha/código errado não muda nada.
   */
  function restaurarSemBanco(id: unknown, segredo: SegredoAcesso): Promise<ResultadoRestaurarSemBanco> {
    return fila.executar(async () => {
      exigirFechado()
      if (!segredo || typeof segredo !== 'object' || (segredo.tipo !== 'senha' && segredo.tipo !== 'codigo') ||
        typeof segredo.valor !== 'string' || !segredo.valor) {
        throw new Error('Informe a senha ou o código.')
      }
      const alvo = resolverBackup(id, pastas())
      const motivoErrado = segredo.tipo === 'senha' ? 'senha_incorreta' : 'codigo_incorreto'
      let chave: Buffer | null = null
      let trocarChaves = false
      const atuais = existsSync(caminhoChaves) ? lerChavesAtuais() : null
      if (atuais) {
        try {
          chave = desembrulhar(atuais, segredo)
        } catch (erro) {
          if (erro instanceof SenhaIncorreta || erro instanceof CodigoIncorreto) return { ok: false, motivo: motivoErrado }
          if (!(erro instanceof ArquivoChavesInvalido)) throw erro
          trocarChaves = true // estragado: tenta a cópia do conjunto
        }
      } else if (existsSync(caminhoChaves)) {
        trocarChaves = true // existe mas não é JSON
      }
      if (!chave) {
        if (!alvo.chaves) return { ok: false, motivo: 'sem_chaves' }
        let doConjunto: ArquivoChaves
        try {
          doConjunto = JSON.parse(readFileSync(alvo.chaves, 'utf8')) as ArquivoChaves
          chave = desembrulhar(doConjunto, segredo)
        } catch (erro) {
          if (erro instanceof SenhaIncorreta || erro instanceof CodigoIncorreto) return { ok: false, motivo: motivoErrado }
          return { ok: false, motivo: 'chaves_invalidas' }
        }
      }
      await restaurar({
        copia: alvo.copia,
        chavesDaCopia: alvo.chaves,
        trocarChaves,
        raizDados: o.raizDados,
        pastaBackups: o.pastaBackups,
        chaveMestra: chave,
        agora: o.agora(),
        io: o.io
      })
      return { ok: true }
    })
  }

  /** Resolve o id, fecha o banco pelo serviço de acesso e restaura. Se der certo, o banco fica fechado (reiniciar). */
  function restaurarPorId(id: unknown): Promise<void> {
    return fila.executar(async () => {
      exigirAberto()
      const alvo = resolverBackup(id, pastas()) // valida antes de fechar qualquer coisa
      await o.acesso.comBancoFechado(async (chave) => {
        await restaurar({
          copia: alvo.copia,
          chavesDaCopia: alvo.chaves,
          raizDados: o.raizDados,
          pastaBackups: o.pastaBackups,
          chaveMestra: chave,
          agora: o.agora(),
          io: o.io
        })
      })
    })
  }

  function iniciarAgendamento(relogio: Relogio, aoErro?: (e: unknown) => void) {
    return agendarBackups(executarAutomatico, relogio, { ultimoBackup: () => estadoInterno().ultimoLocal, aoErro })
  }

  function criarAoSair(sair: () => void, relogio: Relogio, aoTerminar?: (d: DesfechoLimite) => void) {
    return criarSaidaComBackup({
      backup: executarAutomatico,
      sair,
      deveFazer: () => o.acesso.aberto(),
      relogio,
      limiteMs: LIMITE_BACKUP_AO_SAIR_MS,
      aoTerminar
    })
  }

  return {
    fazerAgora, executarAutomatico, estado, definirPastaExterna, removerPastaExterna, listar, restaurar: restaurarPorId,
    listarSemBanco, restaurarSemBanco, exigirAberto, iniciarAgendamento, criarAoSair
  }
}

export type ServicoBackup = ReturnType<typeof criarServicoBackup>
