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
  listarBackups, pastaExternaPermitida, resolverBackup, restaurar, umaDeCadaVez, verificarCopia, type DesfechoLimite, type IoBackup,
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
  // última falha do backup automático, local ou no disco externo (só em memória: some ao reiniciar ou quando um
  // backup dá certo)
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
      // o aviso de 7 dias sem disco externo demora: a falha do externo aparece já em Configurações/Início
      else if (r.externoMotivo === 'desconectado') {
        ultimaFalha = { mensagem: 'O backup no disco externo não foi feito: o disco não está conectado.', quando }
      } else if (r.externoMotivo === 'falhou') {
        ultimaFalha = { mensagem: 'O backup no disco externo falhou. Confira o disco e faça um backup em Configurações.', quando }
      }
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

  /** Mesmo código de recuperação embrulhando a mesma chave: os dois arquivos são do mesmo acesso. */
  function mesmoAcesso(a: ArquivoChaves, b: ArquivoChaves): boolean {
    return a.salCodigo === b.salCodigo && a.chaveMestraPorCodigo === b.chaveMestraPorCodigo
  }

  /**
   * Desbloqueia a chave mestra com a senha ou o código e restaura. Primeiro pelo chaves.json atual; se ele faltar,
   * estiver estragado, não aceitar o segredo ou a chave dele não abrir a cópia escolhida (ex.: um acesso novo foi
   * criado por engano), tenta a cópia de chaves do próprio conjunto com o mesmo segredo. Quando a chave do conjunto
   * é de outro acesso, chaves.json é trocado pela cópia do conjunto (o atual fica guardado na pasta "antes").
   * Senha/código errado não muda nada.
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
      let segredoRecusado = false
      const atuais = existsSync(caminhoChaves) ? lerChavesAtuais() : null
      if (atuais) {
        try {
          chave = desembrulhar(atuais, segredo)
        } catch (erro) {
          if (erro instanceof SenhaIncorreta || erro instanceof CodigoIncorreto) segredoRecusado = true
          else if (!(erro instanceof ArquivoChavesInvalido)) throw erro
        }
      }
      // a chave atual abre a cópia: caminho normal, chaves.json fica como está
      if (chave && verificarCopia(alvo.copia, chave)) {
        await restaurarCom(alvo, chave, false)
        return { ok: true }
      }
      // tenta a cópia de chaves do conjunto com o mesmo segredo
      let doConjunto: ArquivoChaves | null = null
      let chaveConjunto: Buffer | null = null
      let motivoConjunto: 'sem_chaves' | 'chaves_invalidas' | 'errado' = 'sem_chaves'
      if (alvo.chaves) {
        try {
          doConjunto = JSON.parse(readFileSync(alvo.chaves, 'utf8')) as ArquivoChaves
          chaveConjunto = desembrulhar(doConjunto, segredo)
        } catch (erro) {
          motivoConjunto = erro instanceof SenhaIncorreta || erro instanceof CodigoIncorreto ? 'errado' : 'chaves_invalidas'
        }
      }
      if (doConjunto && chaveConjunto) {
        // atual faltando/estragado ou de outro acesso → troca; mesmo acesso (só a senha mudou) → mantém o atual
        trocarChaves = !atuais || (!chave && !segredoRecusado) || !mesmoAcesso(atuais, doConjunto)
        // restaurar() confere a cópia com esta chave e recusa sem mexer em nada se não abrir
        await restaurarCom(alvo, chaveConjunto, trocarChaves)
        return { ok: true }
      }
      if (chave) {
        // a chave atual não abre a cópia e o conjunto não ajuda: restaurar() recusa com a mensagem clara
        await restaurarCom(alvo, chave, false)
        return { ok: true }
      }
      if (segredoRecusado || motivoConjunto === 'errado') return { ok: false, motivo: motivoErrado }
      return { ok: false, motivo: motivoConjunto === 'chaves_invalidas' ? 'chaves_invalidas' : 'sem_chaves' }
    })
  }

  async function restaurarCom(alvo: { copia: string; chaves: string | null }, chave: Buffer, trocarChaves: boolean) {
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

  function criarAoSair(
    sair: () => void,
    relogio: Relogio,
    avisos: { aoComecar?: () => void; aoTerminar?: (d: DesfechoLimite) => void } = {}
  ) {
    return criarSaidaComBackup({
      backup: executarAutomatico,
      sair,
      deveFazer: () => o.acesso.aberto(),
      relogio,
      limiteMs: LIMITE_BACKUP_AO_SAIR_MS,
      aoComecar: avisos.aoComecar,
      aoTerminar: avisos.aoTerminar
    })
  }

  return {
    fazerAgora, executarAutomatico, estado, definirPastaExterna, removerPastaExterna, listar, restaurar: restaurarPorId,
    listarSemBanco, restaurarSemBanco, exigirAberto, iniciarAgendamento, criarAoSair
  }
}

export type ServicoBackup = ReturnType<typeof criarServicoBackup>
