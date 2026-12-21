import type { Db } from '../banco'
import { dataISOValida } from '@/shared/data'
import { diasParaVencer, faixaVencimento, proximoAniversario, separarConcluidos, somarDias, textoDias } from '@/shared/dominio'
import {
  SITUACOES_RENOVACAO, SITUACOES_SINISTRO, type Etapa, type IdSecaoAtencao, type ItemAtencao, type Produto,
  type SecaoAtencao
} from '@/shared/tipos'
import { listarRenovaveis } from './renovacoes'
import { listarSinistros } from './sinistros'

/** Quantos itens cada seção mostra no Início; o resto fica atrás de "Ver todos". */
export const MAX_ITENS_ATENCAO = 5
/** Janela do aviso de reajuste do plano de saúde. */
export const DIAS_ANIVERSARIO_SAUDE = 60

const TITULOS: Record<IdSecaoAtencao, string> = {
  sinistros: 'Sinistros em andamento',
  cancelamentos: 'Pedidos de cancelamento em andamento',
  vencidos: 'Vencidos sem resposta',
  ate30: 'Vencimentos nos próximos 30 dias',
  cotacoes: 'Cotações para retornar',
  de31a60: 'Vencimentos de 31 a 60 dias',
  saude: 'Aniversário de plano de saúde (reajuste)'
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/**
 * "O que precisa de atenção": seções já na ordem do Início, sem as vazias, cada uma com no máximo 5 itens (`total` diz quantos
 * existem). Só clientes fora da Lixeira. `hoje` é parâmetro; nada lê o relógio.
 *  1. sinistros em andamento (aberto/em análise), o mais antigo primeiro
 *  1b. pedidos de cancelamento esperando a seguradora, o mais antigo primeiro
 *  2. vencidos sem resposta (situação "sem contato" ou "aguardando cliente"), o mais atrasado primeiro
 *  3. vencem em até 30 dias, o mais próximo primeiro
 *  4. cotações abertas com retorno hoje ou atrasado, o mais atrasado primeiro
 *  5. vencem de 31 a 60 dias
 *  6. aniversário (reajuste) de plano de saúde em até 60 dias
 * Renovações já concluídas (renovado, não renovou) ou com vigência seguinte não entram.
 */
export function listarAtencao(db: Db, hoje: string): SecaoAtencao[] {
  const renovaveis = separarConcluidos(listarRenovaveis(db, hoje, DIAS_ANIVERSARIO_SAUDE)).ativos
    .map((i) => ({ i, dias: diasParaVencer(i.fim, hoje) }))
  const porFim = (a: { i: { fim: string; clienteNome: string; contratoId: number } }, b: typeof a) =>
    a.i.fim.localeCompare(b.i.fim) || a.i.clienteNome.localeCompare(b.i.clienteNome, 'pt-BR', { sensitivity: 'base' }) || a.i.contratoId - b.i.contratoId
  const deRenovacao = ({ i, dias }: (typeof renovaveis)[number], sufixo = ''): ItemAtencao => ({
    clienteId: i.clienteId, clienteNome: i.clienteNome, produto: i.produto, data: i.fim, faixa: faixaVencimento(dias),
    motivo: `Seguro ${textoDias(i.fim, hoje)}${sufixo}`
  })

  const sinistros = listarSinistros(db, { situacao: 'andamento' }).map((s): ItemAtencao => ({
    clienteId: s.clienteId, clienteNome: s.clienteNome, produto: s.produto, data: s.data, faixa: null,
    motivo: `${s.tipo} · ${SITUACOES_SINISTRO[s.situacao]}`
  }))

  const cancelamentos = (db.prepare(
    `SELECT c.cliente_id, cl.nome, c.produto, c.cancelamento_solicitado_em AS em, c.cancelamento_pedido_motivo AS motivo
       FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL AND c.situacao = 'ativo' AND c.cancelamento_solicitado_em IS NOT NULL
      ORDER BY c.cancelamento_solicitado_em, c.id`
  ).all() as { cliente_id: number; nome: string; produto: Produto; em: string; motivo: string | null }[])
    .map((c): ItemAtencao => ({
      clienteId: c.cliente_id, clienteNome: c.nome, produto: c.produto, data: c.em, faixa: null,
      motivo: `Cancelamento pedido, esperando a seguradora${c.motivo ? ` · ${c.motivo}` : ''}`
    }))

  const vencidos = renovaveis.filter((x) => x.dias < 0 && (x.i.situacao === 'sem_contato' || x.i.situacao === 'aguardando_cliente'))
    .sort(porFim).map((x) => deRenovacao(x, ` · ${SITUACOES_RENOVACAO[x.i.situacao]}`))
  const ate30 = renovaveis.filter((x) => x.dias >= 0 && x.dias <= 30).sort(porFim).map((x) => deRenovacao(x, ` · ${SITUACOES_RENOVACAO[x.i.situacao]}`))
  const de31a60 = renovaveis.filter((x) => x.dias > 30 && x.dias <= 60).sort(porFim).map((x) => deRenovacao(x))

  const cotacoes = (db.prepare(
    `SELECT q.id, q.cliente_id, cl.nome, q.produto, q.etapa, q.retornar_em
       FROM cotacoes q JOIN clientes cl ON cl.id = q.cliente_id
      WHERE cl.apagado_em IS NULL AND q.etapa IN ('nova', 'enviada', 'aguardando')
        AND q.retornar_em IS NOT NULL AND q.retornar_em <= ?
      ORDER BY q.retornar_em, q.id`
  ).all(hoje) as { id: number; cliente_id: number; nome: string; produto: Produto; etapa: Etapa; retornar_em: string }[])
    .map((q): ItemAtencao => {
      const atraso = -diasParaVencer(q.retornar_em, hoje)
      return {
        clienteId: q.cliente_id, clienteNome: q.nome, produto: q.produto, data: q.retornar_em, faixa: null,
        // 'nova', 'enviada' e 'aguardando' são todas "em aberto" para quem usa (a cotação já foi mandada ao cliente)
        motivo: `Retorno ${atraso === 0 ? 'hoje' : `atrasado há ${plural(atraso, 'dia', 'dias')}`} · cotação em aberto`
      }
    })

  const limiteSaude = somarDias(hoje, DIAS_ANIVERSARIO_SAUDE)
  const saude = (db.prepare(
    `SELECT c.id, c.cliente_id, cl.nome, c.produto,
            CASE WHEN json_valid(c.campos_produto) THEN json_extract(c.campos_produto, '$.aniversario') END AS aniversario
       FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL AND c.situacao = 'ativo' AND c.produto = 'convenios_saude'
        AND NOT EXISTS (SELECT 1 FROM contratos s WHERE s.renovado_de = c.id)`
  ).all() as { id: number; cliente_id: number; nome: string; produto: Produto; aniversario: unknown }[])
    .filter((c) => dataISOValida(c.aniversario))
    .map((c) => ({ c, proximo: proximoAniversario(c.aniversario as string, hoje) }))
    .filter((x) => x.proximo <= limiteSaude)
    .sort((a, b) => a.proximo.localeCompare(b.proximo) || a.c.nome.localeCompare(b.c.nome, 'pt-BR', { sensitivity: 'base' }) || a.c.id - b.c.id)
    .map(({ c, proximo }): ItemAtencao => ({
      clienteId: c.cliente_id, clienteNome: c.nome, produto: c.produto, data: proximo, faixa: null,
      motivo: `Reajuste do plano ${proximo === hoje ? 'hoje' : textoDias(proximo, hoje)}`
    }))

  const todas: [IdSecaoAtencao, ItemAtencao[]][] = [
    ['sinistros', sinistros], ['cancelamentos', cancelamentos], ['vencidos', vencidos], ['ate30', ate30], ['cotacoes', cotacoes], ['de31a60', de31a60], ['saude', saude]
  ]
  return todas
    .filter(([, itens]) => itens.length > 0)
    .map(([id, itens]) => ({ id, titulo: TITULOS[id], total: itens.length, itens: itens.slice(0, MAX_ITENS_ATENCAO) }))
}
