import { statSync } from 'node:fs'
import type { EstadoBackup, ItemBackup, ResultadoBackup } from '@/shared/api'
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

  function estado(): EstadoBackup {
    const cfg = lerConfigBackup(o.raizDados)
    return estadoBackup({
      pastaBackups: o.pastaBackups,
      pastaExterna: cfg.pastaExterna,
      hoje: o.agora().slice(0, 10),
      ultimoExternoConhecido: cfg.ultimoExterno
    })
  }

  /** Grava a pasta escolhida na caixa de diálogo do main. false se não existir ou estiver dentro das pastas do programa. */
  function definirPastaExterna(pasta: string): boolean {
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
    const { pastaExterna: _p, ultimoExterno: _u, ...resto } = lerConfigBackup(o.raizDados)
    gravarConfigBackup(o.raizDados, resto)
    return estado()
  }

  const listar = (): ItemBackup[] => listarBackups(pastas())

  /** Resolve o id, fecha o banco pelo serviço de acesso e restaura. Se der certo, o banco fica fechado (reiniciar). */
  function restaurarPorId(id: unknown): Promise<void> {
    return fila.executar(async () => {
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
    return agendarBackups(
      async () => {
        await fazerAgora()
      },
      relogio,
      { ultimoBackup: () => estado().ultimoLocal, aoErro }
    )
  }

  function criarAoSair(sair: () => void, relogio: Relogio, aoTerminar?: (d: DesfechoLimite) => void) {
    return criarSaidaComBackup({
      backup: fazerAgora,
      sair,
      deveFazer: () => o.acesso.aberto(),
      relogio,
      limiteMs: LIMITE_BACKUP_AO_SAIR_MS,
      aoTerminar
    })
  }

  return { fazerAgora, estado, definirPastaExterna, removerPastaExterna, listar, restaurar: restaurarPorId, iniciarAgendamento, criarAoSair }
}

export type ServicoBackup = ReturnType<typeof criarServicoBackup>
