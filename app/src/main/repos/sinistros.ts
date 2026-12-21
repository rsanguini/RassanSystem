import type { Db } from '../banco'
import { dataISOValida } from '@/shared/data'
import { contemTexto, nomeNormalizado } from '@/shared/dominio'
import {
  SITUACOES_SINISTRO, type FiltroCancelados, type FiltroSinistros, type ItemCancelado, type ItemSinistro, type NovoSinistro, type Produto, type Sinistro,
  type SituacaoSinistro
} from '@/shared/tipos'

export class ValidacaoSinistro extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoSinistro'
    Object.setPrototypeOf(this, ValidacaoSinistro.prototype)
  }
}

interface Linha {
  id: number
  contrato_id: number
  data: string
  tipo: string | null
  situacao: SituacaoSinistro
  descricao: string | null
  criado_em: string
}

const paraSinistro = (l: Linha): Sinistro => ({
  id: l.id, contratoId: l.contrato_id, data: l.data, tipo: l.tipo ?? '', situacao: l.situacao,
  descricao: l.descricao, criadoEm: l.criado_em
})

const EM_ANDAMENTO: SituacaoSinistro[] = ['aberto', 'em_analise']

function historicoSinistro(db: Db, id: number, evento: string, em: string, detalhe: string | null = null) {
  db.prepare('INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES (?, ?, ?, ?, ?)').run(
    'sinistro', id, evento, detalhe, em
  )
}

/**
 * Abertos e em análise primeiro, do mais antigo para o mais novo (o mais antigo é o que mais pede atenção);
 * depois pago, negado e encerrado, do mais recente para o mais antigo. Empates pelo id. Cada grupo é ordenado à parte.
 */
export function ordenarSinistros<T extends { id: number; data: string; situacao: SituacaoSinistro }>(itens: T[]): T[] {
  const abertos = itens.filter((i) => EM_ANDAMENTO.includes(i.situacao))
    .sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id)
  const fechados = itens.filter((i) => !EM_ANDAMENTO.includes(i.situacao))
    .sort((a, b) => b.data.localeCompare(a.data) || a.id - b.id)
  return [...abertos, ...fechados]
}

/**
 * Registra a ocorrência de um contrato (ativo ou cancelado: o fato pode ter acontecido durante a vigência).
 * A data não pode ser depois de `hoje`; `hoje` também vira a data de criação e do histórico.
 */
export function abrirSinistro(db: Db, d: NovoSinistro, hoje: string): Sinistro {
  if (!dataISOValida(d.data)) throw new ValidacaoSinistro('Data do sinistro: informe uma data válida.')
  if (d.data > hoje) throw new ValidacaoSinistro('A data do sinistro não pode ser depois de hoje.')
  const tipo = typeof d.tipo === 'string' ? d.tipo.trim() : ''
  if (!tipo) throw new ValidacaoSinistro('Informe o tipo do sinistro.')
  const descricao = typeof d.descricao === 'string' && d.descricao.trim() ? d.descricao.trim() : null
  return db.transaction(() => {
    const c = db.prepare(
      'SELECT cl.apagado_em FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id WHERE c.id = ?'
    ).get(d.contratoId) as { apagado_em: string | null } | undefined
    if (!c) throw new ValidacaoSinistro('Contrato não encontrado.')
    if (c.apagado_em) throw new ValidacaoSinistro('Este cliente está na Lixeira. Restaure-o antes de registrar um sinistro.')
    const r = db.prepare(
      `INSERT INTO sinistros (contrato_id, data, tipo, situacao, descricao, criado_em) VALUES (?, ?, ?, 'aberto', ?, ?)`
    ).run(d.contratoId, d.data, tipo, descricao, hoje)
    const id = Number(r.lastInsertRowid)
    historicoSinistro(db, id, 'aberto', hoje)
    return paraSinistro(db.prepare('SELECT * FROM sinistros WHERE id = ?').get(id) as Linha)
  })()
}

/** Qualquer troca entre as cinco situações, menos para a mesma. Grava "de → para" no histórico, na mesma transação. */
export function mudarSituacaoSinistro(db: Db, id: number, situacao: SituacaoSinistro, hoje: string): void {
  if (typeof situacao !== 'string' || !Object.hasOwn(SITUACOES_SINISTRO, situacao)) {
    throw new ValidacaoSinistro('Situação do sinistro inválida.')
  }
  db.transaction(() => {
    const l = db.prepare(
      `SELECT s.situacao, cl.apagado_em FROM sinistros s JOIN contratos c ON c.id = s.contrato_id
         JOIN clientes cl ON cl.id = c.cliente_id WHERE s.id = ?`
    ).get(id) as { situacao: SituacaoSinistro; apagado_em: string | null } | undefined
    if (!l) throw new ValidacaoSinistro('Sinistro não encontrado.')
    if (l.apagado_em) throw new ValidacaoSinistro('Este cliente está na Lixeira. Restaure-o antes de mudar o sinistro.')
    if (l.situacao === situacao) throw new ValidacaoSinistro('O sinistro já está nesta situação.')
    db.prepare('UPDATE sinistros SET situacao = ? WHERE id = ?').run(situacao, id)
    historicoSinistro(db, id, 'situacao', hoje, `${l.situacao} → ${situacao}`)
  })()
}

/** Sinistros de um contrato (para a ficha), na mesma ordem da tela Sinistros. */
export function listarSinistrosDoContrato(db: Db, contratoId: number): Sinistro[] {
  const linhas = db.prepare('SELECT * FROM sinistros WHERE contrato_id = ?').all(contratoId) as Linha[]
  return ordenarSinistros(linhas.map(paraSinistro))
}

/**
 * Todos os sinistros de clientes fora da Lixeira, com cliente e seguro. Filtros opcionais (todos juntos): texto (cliente, tipo
 * ou descrição), situação ('andamento' = aberto + em análise; 'encerrados' = pago, negado e encerrado), produto e seguradora.
 */
export function listarSinistros(db: Db, filtro: FiltroSinistros = {}): ItemSinistro[] {
  const linhas = db.prepare(
    `SELECT s.*, c.cliente_id, cl.nome AS cliente_nome, c.produto, c.seguradora
       FROM sinistros s JOIN contratos c ON c.id = s.contrato_id JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL`
  ).all() as (Linha & { cliente_id: number; cliente_nome: string; produto: Produto; seguradora: string })[]
  const seg = filtro.seguradora ? nomeNormalizado(filtro.seguradora) : ''
  const situacaoOk = (s: SituacaoSinistro) =>
    !filtro.situacao ||
    (filtro.situacao === 'andamento' ? EM_ANDAMENTO.includes(s) : filtro.situacao === 'encerrados' ? !EM_ANDAMENTO.includes(s) : s === filtro.situacao)
  return ordenarSinistros(linhas.map((l): ItemSinistro => ({
    ...paraSinistro(l), clienteId: l.cliente_id, clienteNome: l.cliente_nome, produto: l.produto, seguradora: l.seguradora
  })).filter((i) =>
    situacaoOk(i.situacao) &&
    (!filtro.produto || i.produto === filtro.produto) &&
    (!seg || nomeNormalizado(i.seguradora) === seg) &&
    (!filtro.texto || contemTexto(i.clienteNome, filtro.texto) || contemTexto(i.tipo, filtro.texto) || contemTexto(i.descricao, filtro.texto))
  ))
}

/**
 * Cancelados no meio da vigência e "não renovou" (ativos marcados assim e sem vigência seguinte), de clientes fora
 * da Lixeira. Data mais recente primeiro; empate pelo contrato de maior id. Filtros opcionais: nome do cliente, tipo e produto.
 */
export function listarCancelados(db: Db, filtro: FiltroCancelados = {}): ItemCancelado[] {
  const linhas = db.prepare(
    `SELECT c.id, c.cliente_id, cl.nome, c.produto, c.seguradora, c.situacao, c.fim, c.cancelado_em, c.motivo_cancelamento
       FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL
        AND (c.situacao = 'cancelado'
          OR (c.situacao = 'ativo' AND c.situacao_renovacao = 'nao_renovou'
              AND NOT EXISTS (SELECT 1 FROM contratos s WHERE s.renovado_de = c.id)))`
  ).all() as {
    id: number; cliente_id: number; nome: string; produto: Produto; seguradora: string; situacao: 'ativo' | 'cancelado'
    fim: string; cancelado_em: string | null; motivo_cancelamento: string | null
  }[]
  return linhas
    .map((l): ItemCancelado => l.situacao === 'cancelado'
      ? {
          contratoId: l.id, clienteId: l.cliente_id, clienteNome: l.nome, produto: l.produto, seguradora: l.seguradora,
          tipo: 'cancelado', data: l.cancelado_em ?? l.fim, motivo: l.motivo_cancelamento
        }
      : {
          contratoId: l.id, clienteId: l.cliente_id, clienteNome: l.nome, produto: l.produto, seguradora: l.seguradora,
          tipo: 'nao_renovou', data: l.fim, motivo: null
        })
    .filter((i) =>
      (!filtro.tipo || i.tipo === filtro.tipo) && (!filtro.produto || i.produto === filtro.produto) &&
      (!filtro.texto || contemTexto(i.clienteNome, filtro.texto)))
    .sort((a, b) => b.data.localeCompare(a.data) || b.contratoId - a.contratoId)
}
