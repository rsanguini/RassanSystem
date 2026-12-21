import type { Db } from '../banco'
import { erroDocumento, erroPlaca, mascaraCnpj, normalizarPlaca } from '@/shared/campos'
import { dataISOValida } from '@/shared/data'
import { diasParaVencer, faixaVencimento, nomeNormalizado } from '@/shared/dominio'
import { CAMPOS_PRODUTO } from '@/shared/produtos'
import {
  PRODUTOS, type Contrato, type ContratoFicha, type NovoContrato, type Produto, type SituacaoRenovacao
} from '@/shared/tipos'
import { vidasAtivas } from './beneficiarios'
import { totaisSaude } from './saude'

export class ValidacaoContrato extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoContrato'
    Object.setPrototypeOf(this, ValidacaoContrato.prototype)
  }
}

interface Linha {
  id: number
  cliente_id: number
  produto: Produto
  seguradora: string
  numero_apolice: string | null
  inicio: string
  fim: string
  premio: number | null
  forma_pagamento: string | null
  situacao: 'ativo' | 'cancelado'
  situacao_renovacao: SituacaoRenovacao
  cancelado_em: string | null
  motivo_cancelamento: string | null
  campos_produto: string
  criado_em: string
  /** colunas da migração 003 (NULL quando não há pedido ou renovação em andamento) */
  cancelamento_solicitado_em?: string | null
  cancelamento_pedido_motivo?: string | null
  renovacao_retornar_em?: string | null
  renovacao_nota?: string | null
}

/**
 * `inicio` é opcional na tela, mas a coluna da migração 001 é NOT NULL: sem início guardamos '' e
 * devolvemos null. `premio` fica em reais na coluna REAL (a 001 define REAL; não há migração para centavos).
 */
function paraContrato(l: Linha): Contrato {
  let campos: Record<string, string> = {}
  try {
    const c = JSON.parse(l.campos_produto)
    if (c && typeof c === 'object' && !Array.isArray(c)) campos = c
  } catch { /* linha malformada: mostra sem campos */ }
  return {
    id: l.id, clienteId: l.cliente_id, produto: l.produto, seguradora: l.seguradora,
    numeroApolice: l.numero_apolice, inicio: l.inicio || null, fim: l.fim, premio: l.premio,
    formaPagamento: l.forma_pagamento, situacao: l.situacao, situacaoRenovacao: l.situacao_renovacao,
    canceladoEm: l.cancelado_em, motivoCancelamento: l.motivo_cancelamento, camposProduto: campos,
    criadoEm: l.criado_em,
    // só quando existem: o contrato sem pedido nem renovação em andamento continua com o mesmo formato de antes
    ...(l.cancelamento_solicitado_em ? { cancelamentoSolicitadoEm: l.cancelamento_solicitado_em } : {}),
    ...(l.cancelamento_pedido_motivo ? { cancelamentoPedidoMotivo: l.cancelamento_pedido_motivo } : {}),
    ...(l.renovacao_retornar_em ? { renovacaoRetornarEm: l.renovacao_retornar_em } : {}),
    ...(l.renovacao_nota ? { renovacaoNota: l.renovacao_nota } : {})
  }
}

const vazioNulo = (s?: string) => (s && s.trim() ? s.trim() : null)

export function historicoContrato(db: Db, id: number, evento: string, em: string, detalhe: string | null = null) {
  db.prepare('INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES (?, ?, ?, ?, ?)').run(
    'contrato', id, evento, detalhe, em
  )
}

/** Prêmio é opcional; quando vem, tem de ser um número finito de zero ou mais. */
export function validarPremio(premio: unknown): void {
  if (premio != null && (typeof premio !== 'number' || !Number.isFinite(premio) || premio < 0)) {
    throw new ValidacaoContrato('Prêmio: informe um valor de zero ou mais.')
  }
}

function validarCampos(produto: Produto, entrada: Record<string, string> | undefined) {
  const defs = CAMPOS_PRODUTO[produto]
  const campos: Record<string, string> = {}
  for (const [chave, valor] of Object.entries(entrada ?? {})) {
    const def = defs.find((c) => c.chave === chave)
    if (!def) throw new ValidacaoContrato(`O campo "${chave}" não existe para este produto.`)
    const v = typeof valor === 'string' ? valor.trim() : valor == null ? '' : String(valor).trim()
    if (!v) continue
    if (def.tipo === 'data' && !dataISOValida(v)) throw new ValidacaoContrato(`${def.rotulo}: data inválida.`)
    if (def.tipo === 'opcoes' && !def.opcoes?.some((o) => o.valor === v)) {
      throw new ValidacaoContrato(`${def.rotulo}: opção inválida.`)
    }
    if (chave === 'placa') {
      const e = erroPlaca(v)
      if (e) throw new ValidacaoContrato(e)
      campos[chave] = normalizarPlaca(v)
    } else if (chave === 'cnpj') {
      const e = erroDocumento(v, 'empresa')
      if (e) throw new ValidacaoContrato(e)
      campos[chave] = mascaraCnpj(v)
    } else campos[chave] = v
  }
  for (const def of defs) {
    if (def.obrigatorio && !campos[def.chave]) throw new ValidacaoContrato(`Informe: ${def.rotulo}.`)
  }
  return campos
}

export function obterContrato(db: Db, id: number): Contrato | null {
  const l = db.prepare('SELECT * FROM contratos WHERE id = ?').get(id) as Linha | undefined
  return l ? paraContrato(l) : null
}

function existente(db: Db, id: number): Contrato {
  const c = obterContrato(db, id)
  if (!c) throw new ValidacaoContrato('Contrato não encontrado.')
  return c
}

/** `hoje` vira a data de criação e do histórico. */
export function criarContrato(db: Db, d: NovoContrato, hoje: string): Contrato {
  if (!PRODUTOS.some((p) => p.id === d.produto)) throw new ValidacaoContrato('Escolha um produto válido.')
  const seguradora = vazioNulo(d.seguradora)
  if (!seguradora) throw new ValidacaoContrato('Informe a seguradora.')
  if (!d.fim) throw new ValidacaoContrato('Informe o fim da vigência.')
  if (!dataISOValida(d.fim)) throw new ValidacaoContrato('Fim da vigência: data inválida.')
  const inicio = vazioNulo(d.inicio)
  if (inicio) {
    if (!dataISOValida(inicio)) throw new ValidacaoContrato('Início da vigência: data inválida.')
    if (inicio > d.fim) throw new ValidacaoContrato('O início da vigência não pode ser depois do fim.')
  }
  validarPremio(d.premio)
  const campos = validarCampos(d.produto, d.camposProduto)
  if (!db.prepare('SELECT 1 FROM clientes WHERE id = ?').get(d.clienteId)) {
    throw new ValidacaoContrato('Cliente não encontrado.')
  }
  return db.transaction(() => {
    const r = db.prepare(
      `INSERT INTO contratos (cliente_id, produto, seguradora, numero_apolice, inicio, fim, premio,
         forma_pagamento, campos_produto, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(d.clienteId, d.produto, seguradora, vazioNulo(d.numeroApolice), inicio ?? '', d.fim,
      d.premio ?? null, vazioNulo(d.formaPagamento), JSON.stringify(campos), hoje)
    const id = Number(r.lastInsertRowid)
    historicoContrato(db, id, 'criado', hoje)
    return obterContrato(db, id)!
  })()
}

/** Nunca apaga a linha: muda a situação e guarda data e motivo. Um pedido de cancelamento em andamento deixa de existir (vira o cancelamento). */
export function cancelarContrato(db: Db, id: number, data: string, motivo: string): void {
  const m = (motivo ?? '').trim()
  if (!m) throw new ValidacaoContrato('Informe o motivo do cancelamento.')
  if (!dataISOValida(data)) throw new ValidacaoContrato('Data do cancelamento inválida.')
  db.transaction(() => {
    const c = existente(db, id)
    if (c.situacao === 'cancelado') throw new ValidacaoContrato('Este contrato já está cancelado.')
    db.prepare(`UPDATE contratos SET situacao='cancelado', cancelado_em=?, motivo_cancelamento=?,
        cancelamento_solicitado_em=NULL, cancelamento_pedido_motivo=NULL WHERE id=?`)
      .run(data, m, id)
    historicoContrato(db, id, 'cancelado', data, m)
  })()
}

export function reativarContrato(db: Db, id: number, hoje: string): void {
  db.transaction(() => {
    const c = existente(db, id)
    if (c.situacao !== 'cancelado') throw new ValidacaoContrato('Só é possível reativar um contrato cancelado.')
    db.prepare(`UPDATE contratos SET situacao='ativo', cancelado_em=NULL, motivo_cancelamento=NULL WHERE id=?`).run(id)
    historicoContrato(db, id, 'reativado', hoje)
  })()
}

/** Todos os contratos (de qualquer cliente), na ordem de cadastro. Para relatórios; quem lista para a tela usa `listarContratos`. */
export function todosContratos(db: Db): (Contrato & { renovadoDe: number | null })[] {
  return (db.prepare('SELECT * FROM contratos ORDER BY id').all() as (Linha & { renovado_de: number | null })[])
    .map((l) => ({ ...paraContrato(l), renovadoDe: l.renovado_de }))
}

/** Contratos do cliente, mais próximos do vencimento primeiro; cancelados por último. */
export function listarContratos(db: Db, clienteId: number, hoje: string): ContratoFicha[] {
  const linhas = db.prepare('SELECT * FROM contratos WHERE cliente_id = ?').all(clienteId) as Linha[]
  return linhas
    .map(paraContrato)
    .map((c) => {
      const dias = diasParaVencer(c.fim, hoje)
      return {
        ...c, dias, faixa: faixaVencimento(dias),
        vidasAtivas: c.produto === 'convenios_saude' ? vidasAtivas(db, c.id, hoje) : null,
        totaisSaude: c.produto === 'convenios_saude' ? totaisSaude(db, c.id, hoje) : null
      }
    })
    .sort((a, b) =>
      Number(a.situacao === 'cancelado') - Number(b.situacao === 'cancelado') || a.fim.localeCompare(b.fim) || a.id - b.id)
}

/** Seguradoras que aparecem nos contratos de clientes fora da Lixeira (sem repetir por acento ou caixa), em ordem alfabética. */
export function listarSeguradoras(db: Db): string[] {
  const linhas = db.prepare(
    `SELECT DISTINCT c.seguradora FROM contratos c JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.apagado_em IS NULL AND TRIM(c.seguradora) <> '' ORDER BY c.seguradora`
  ).all() as { seguradora: string }[]
  const vistos = new Map<string, string>()
  for (const { seguradora } of linhas) {
    const nome = seguradora.trim()
    const chave = nomeNormalizado(nome)
    if (!vistos.has(chave)) vistos.set(chave, nome)
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }))
}
