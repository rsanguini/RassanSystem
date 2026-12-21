import type { Db } from '../banco'
import { dataISOValida } from '@/shared/data'
import {
  contemTexto, diasParaVencer, faixaVencimento, filtrarRenovacoes, nomeNormalizado, ordenarRenovacoes, separarConcluidos
} from '@/shared/dominio'
import {
  SITUACOES_RENOVACAO, type Contrato, type ContagemInicio, type FiltroRenovacoes, type ItemRenovacao, type NovaVigencia, type Produto, type SituacaoRenovacao
} from '@/shared/tipos'
import { historicoContrato, obterContrato, validarPremio, ValidacaoContrato } from './contratos'

interface LinhaItem {
  id: number
  cliente_id: number
  nome: string
  produto: Produto
  seguradora: string
  fim: string
  situacao_renovacao: SituacaoRenovacao
  renovacao_retornar_em: string | null
  renovacao_nota: string | null
}

const EM_ANDAMENTO: SituacaoRenovacao[] = ['aguardando_cliente', 'em_negociacao']

/**
 * Contratos ativos de clientes fora da Lixeira que vencem em até `ate` dias de `hoje` (0 = vence hoje) ou
 * já venceram. Contratos que já têm uma vigência seguinte (`renovado_de` apontando para eles) saem da lista.
 * "Renovado" e "não renovou" sem sucessor continuam, para a tela mostrá-los em "Ver concluídos".
 * Filtros opcionais (todos juntos): nome do cliente, produto, seguradora, faixa de vencimento e situação da renovação.
 */
export function listarRenovaveis(db: Db, hoje: string, ate: number = 60, filtro: FiltroRenovacoes = {}): ItemRenovacao[] {
  const linhas = db.prepare(
    `SELECT c.id, c.cliente_id, cl.nome, c.produto, c.seguradora, c.fim, c.situacao_renovacao,
            c.renovacao_retornar_em, c.renovacao_nota
       FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id
      WHERE c.situacao = 'ativo' AND cl.apagado_em IS NULL
        AND NOT EXISTS (SELECT 1 FROM contratos s WHERE s.renovado_de = c.id)`
  ).all() as LinhaItem[]
  const seg = filtro.seguradora ? nomeNormalizado(filtro.seguradora) : ''
  const itens: ItemRenovacao[] = linhas
    // renovação registrada como em andamento aparece mesmo antes da janela (quem registrou quer acompanhar)
    .filter((l) => diasParaVencer(l.fim, hoje) <= ate || (EM_ANDAMENTO.includes(l.situacao_renovacao) && l.renovacao_retornar_em !== null))
    .filter((l) => !filtro.texto || contemTexto(l.nome, filtro.texto))
    .filter((l) => !seg || nomeNormalizado(l.seguradora) === seg)
    .filter((l) => !filtro.faixa || faixaVencimento(diasParaVencer(l.fim, hoje)) === filtro.faixa)
    .map((l) => ({
      contratoId: l.id, clienteId: l.cliente_id, clienteNome: l.nome, produto: l.produto,
      seguradora: l.seguradora, fim: l.fim, situacao: l.situacao_renovacao,
      ...(l.renovacao_retornar_em ? { retornarEm: l.renovacao_retornar_em } : {}),
      ...(l.renovacao_nota ? { nota: l.renovacao_nota } : {})
    }))
  return ordenarRenovacoes(filtrarRenovacoes(itens, { produto: filtro.produto, situacao: filtro.situacao }), 'urgencia', hoje)
}

/**
 * Só muda a situação da renovação; "não renovou" não cancela. "Renovado" só é aceito se a vigência seguinte já
 * existe: quem marca renovado é renovar(), junto com a nova vigência (a tela abre o formulário e não grava antes).
 */
export function marcarRenovacao(db: Db, contratoId: number, situacao: SituacaoRenovacao): void {
  if (!Object.hasOwn(SITUACOES_RENOVACAO, situacao)) throw new ValidacaoContrato('Situação de renovação inválida.')
  const c = obterContrato(db, contratoId)
  if (!c) throw new ValidacaoContrato('Contrato não encontrado.')
  if (c.situacao !== 'ativo') throw new ValidacaoContrato('Só é possível marcar a renovação de um contrato ativo.')
  if (situacao === 'renovado' && !db.prepare('SELECT 1 FROM contratos WHERE renovado_de = ?').get(contratoId)) {
    throw new ValidacaoContrato('Para marcar como renovado, cadastre a nova vigência (botão "Renovado").')
  }
  // fora de "em andamento", a data de retorno e a anotação da renovação deixam de valer
  if (EM_ANDAMENTO.includes(situacao)) db.prepare('UPDATE contratos SET situacao_renovacao = ? WHERE id = ?').run(situacao, contratoId)
  else {
    db.prepare('UPDATE contratos SET situacao_renovacao = ?, renovacao_retornar_em = NULL, renovacao_nota = NULL WHERE id = ?')
      .run(situacao, contratoId)
  }
}

/**
 * Cria a vigência seguinte (copia cliente, produto, forma de pagamento e campos do produto; a apólice fica
 * em branco) e marca a anterior como renovada, tudo numa transação. A anterior continua no histórico.
 * `hoje` vira a data de criação e do histórico.
 */
export function renovar(db: Db, contratoId: number, nova: NovaVigencia, hoje: string): Contrato {
  return db.transaction(() => {
    const velho = obterContrato(db, contratoId)
    if (!velho) throw new ValidacaoContrato('Contrato não encontrado.')
    if (velho.situacao !== 'ativo') throw new ValidacaoContrato('Só é possível renovar um contrato ativo.')
    const cli = db.prepare('SELECT apagado_em FROM clientes WHERE id = ?').get(velho.clienteId) as
      { apagado_em: string | null } | undefined
    if (!cli || cli.apagado_em) throw new ValidacaoContrato('Este cliente está na Lixeira. Restaure-o antes de renovar.')
    if (db.prepare('SELECT 1 FROM contratos WHERE renovado_de = ?').get(contratoId)) {
      throw new ValidacaoContrato('Este contrato já foi renovado.')
    }
    if (!dataISOValida(nova.inicio)) throw new ValidacaoContrato('Início da nova vigência: data inválida.')
    if (!dataISOValida(nova.fim)) throw new ValidacaoContrato('Fim da nova vigência: data inválida.')
    if (nova.inicio > nova.fim) throw new ValidacaoContrato('O início da vigência não pode ser depois do fim.')
    if (nova.fim <= velho.fim) throw new ValidacaoContrato('A nova vigência precisa terminar depois da anterior.')
    validarPremio(nova.premio)
    const seguradora = nova.seguradora?.trim() || velho.seguradora
    const r = db.prepare(
      `INSERT INTO contratos (cliente_id, produto, seguradora, numero_apolice, inicio, fim, premio,
         forma_pagamento, renovado_de, campos_produto, criado_em) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
    ).run(velho.clienteId, velho.produto, seguradora, nova.inicio, nova.fim, nova.premio ?? null,
      velho.formaPagamento, velho.id, JSON.stringify(velho.camposProduto), hoje)
    const id = Number(r.lastInsertRowid)
    historicoContrato(db, id, 'criado', hoje, `renovação do contrato ${velho.id}`)
    db.prepare(`UPDATE contratos SET situacao_renovacao = 'renovado' WHERE id = ?`).run(velho.id)
    if (velho.produto === 'convenios_saude') {
      // plano de saúde: as vidas (com entradas, saídas e mensalidades) seguem para a nova vigência; nada é apagado
      const n = db.prepare('UPDATE beneficiarios SET contrato_id = ? WHERE contrato_id = ?').run(id, velho.id).changes
      if (n > 0) {
        historicoContrato(db, velho.id, 'beneficiarios_transferidos', hoje, `${n} para o contrato ${id}`)
        historicoContrato(db, id, 'beneficiarios_recebidos', hoje, `${n} do contrato ${velho.id}`)
      }
    }
    historicoContrato(db, velho.id, 'renovado', hoje, `nova vigência: contrato ${id}`)
    return obterContrato(db, id)!
  })()
}

/**
 * Cotações abertas (nova, enviada ou aguardando) de clientes fora da Lixeira cuja data de retorno já chegou
 * (`retornar_em` até `hoje`, inclusive). Sem data de retorno não conta.
 */
export function contarCotacoesParaRetornar(db: Db, hoje: string): number {
  const r = db.prepare(
    `SELECT COUNT(*) AS n FROM cotacoes q JOIN clientes cl ON cl.id = q.cliente_id
      WHERE cl.apagado_em IS NULL AND q.etapa IN ('nova', 'enviada', 'aguardando')
        AND q.retornar_em IS NOT NULL AND q.retornar_em <= ?`
  ).get(hoje) as { n: number }
  return r.n
}

/** Cartões do Início: só renovações ainda sem desfecho (renovado e não renovou ficam de fora). */
export function contarInicio(db: Db, hoje: string): ContagemInicio {
  const { ativos } = separarConcluidos(listarRenovaveis(db, hoje, 60))
  const dias = ativos.map((i) => diasParaVencer(i.fim, hoje))
  return {
    ate30: dias.filter((d) => d >= 0 && d <= 30).length,
    de31a60: dias.filter((d) => d > 30 && d <= 60).length,
    vencidos: dias.filter((d) => d < 0).length,
    cotacoesParaRetornar: contarCotacoesParaRetornar(db, hoje)
  }
}
