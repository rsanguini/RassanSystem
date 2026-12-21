import type { Db } from '../banco'
import { dataISOValida } from '@/shared/data'
import { contemTexto, DIAS_RETORNO_PADRAO, nomeNormalizado, somarDias } from '@/shared/dominio'
import {
  ETAPAS, ORIGENS_COTACAO, PRODUTOS, type Contrato, type FiltroCotacoes, type Cotacao, type Etapa, type ItemCotacao, type NovaCotacao,
  type NovoContrato, type OrigemCotacao, type Produto
} from '@/shared/tipos'
import { criarContrato, obterContrato } from './contratos'

export const ABERTAS: Etapa[] = ['nova', 'enviada', 'aguardando']

export class ValidacaoCotacao extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoCotacao'
    Object.setPrototypeOf(this, ValidacaoCotacao.prototype)
  }
}

interface Linha {
  id: number
  cliente_id: number
  produto: Produto
  origem: OrigemCotacao
  etapa: Etapa
  retornar_em: string | null
  motivo_perda: string | null
  contrato_id: number | null
  criado_em: string
}

const paraCotacao = (l: Linha): Cotacao => ({
  id: l.id, clienteId: l.cliente_id, produto: l.produto, origem: l.origem, etapa: l.etapa,
  retornarEm: l.retornar_em, motivoPerda: l.motivo_perda, contratoId: l.contrato_id, criadoEm: l.criado_em
})

function obter(db: Db, id: number): Cotacao {
  const l = db.prepare('SELECT * FROM cotacoes WHERE id = ?').get(id) as Linha | undefined
  if (!l) throw new ValidacaoCotacao('Cotação não encontrada.')
  return paraCotacao(l)
}

function exigirClienteAtivo(db: Db, clienteId: number): void {
  const c = db.prepare('SELECT apagado_em FROM clientes WHERE id = ?').get(clienteId) as { apagado_em: string | null } | undefined
  if (!c) throw new ValidacaoCotacao('Cliente não encontrado.')
  if (c.apagado_em) throw new ValidacaoCotacao('Este cliente está na Lixeira. Restaure-o antes de continuar.')
}

function exigirAberta(c: Cotacao): void {
  if (!ABERTAS.includes(c.etapa)) throw new ValidacaoCotacao('Esta cotação já está encerrada.')
}

/**
 * Cria a cotação já como "enviada" (na prática a cotação é feita e mandada ao cliente na hora; 'nova' só existe em dados antigos).
 * Sem `retornarEm`, volta a falar com o cliente em `hoje` + 3 dias.
 */
export function criarCotacao(db: Db, d: NovaCotacao, hoje: string): Cotacao {
  if (!PRODUTOS.some((p) => p.id === d.produto)) throw new ValidacaoCotacao('Escolha um produto válido.')
  if (!Object.hasOwn(ORIGENS_COTACAO, d.origem)) throw new ValidacaoCotacao('Escolha a origem da cotação.')
  if (d.retornarEm !== undefined && d.retornarEm !== null && d.retornarEm !== '' && !dataISOValida(d.retornarEm)) {
    throw new ValidacaoCotacao('Retornar em: data inválida.')
  }
  const retorno = d.retornarEm || somarDias(hoje, DIAS_RETORNO_PADRAO)
  exigirClienteAtivo(db, d.clienteId)
  const r = db.prepare(
    `INSERT INTO cotacoes (cliente_id, produto, origem, etapa, retornar_em, criado_em) VALUES (?, ?, ?, 'enviada', ?, ?)`
  ).run(d.clienteId, d.produto, d.origem, retorno, hoje)
  return obter(db, Number(r.lastInsertRowid))
}

/**
 * Anda entre nova, enviada e aguardando (qualquer ordem) ou marca como perdida (exige motivo).
 * "Fechada" só por `fecharCotacao`. Fechada e perdida são finais nesta versão. `hoje` (opcional) data a mudança no histórico.
 */
export function mudarEtapa(db: Db, id: number, etapa: Etapa, motivo?: string, hoje?: string): void {
  if (!Object.hasOwn(ETAPAS, etapa)) throw new ValidacaoCotacao('Etapa inválida.')
  if (etapa === 'fechada') throw new ValidacaoCotacao('Para fechar a cotação, cadastre o contrato (Fechar cotação).')
  const m = (motivo ?? '').trim()
  if (etapa === 'perdida' && !m) throw new ValidacaoCotacao('Informe o motivo da perda.')
  db.transaction(() => {
    const c = obter(db, id)
    exigirAberta(c)
    exigirClienteAtivo(db, c.clienteId)
    db.prepare('UPDATE cotacoes SET etapa = ?, motivo_perda = ? WHERE id = ?').run(etapa, etapa === 'perdida' ? m : null, id)
    // com `hoje`, a mudança fica datada no histórico (o relatório mensal usa a data); sem ele, como antes
    if (hoje !== undefined && dataISOValida(hoje)) {
      db.prepare('INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES (?, ?, ?, ?, ?)')
        .run('cotacao', id, 'etapa', etapa === 'perdida' ? `perdida — ${m}` : etapa, hoje)
    }
  })()
}

export function alterarRetorno(db: Db, id: number, retornarEm: string): void {
  if (!dataISOValida(retornarEm)) throw new ValidacaoCotacao('Retornar em: data inválida.')
  db.transaction(() => {
    const c = obter(db, id)
    exigirAberta(c)
    exigirClienteAtivo(db, c.clienteId)
    db.prepare('UPDATE cotacoes SET retornar_em = ? WHERE id = ?').run(retornarEm, id)
  })()
}

/**
 * Fecha a cotação criando o contrato (mesmas regras de `criarContrato`) numa única transação e liga os PDFs da
 * cotação ao contrato. Nenhum arquivo é copiado ou movido: continuam na pasta "Cotações" do cliente.
 */
export function fecharCotacao(db: Db, id: number, contrato: NovoContrato, hoje: string): Contrato {
  return db.transaction(() => {
    const c = obter(db, id)
    exigirAberta(c)
    exigirClienteAtivo(db, c.clienteId)
    if (contrato.clienteId !== c.clienteId) throw new ValidacaoCotacao('O contrato precisa ser do mesmo cliente da cotação.')
    if (contrato.produto !== c.produto) throw new ValidacaoCotacao('O contrato precisa ser do mesmo produto da cotação.')
    const novo = criarContrato(db, contrato, hoje)
    db.prepare('UPDATE documentos SET contrato_id = ? WHERE cotacao_id = ?').run(novo.id, id)
    db.prepare(`UPDATE cotacoes SET etapa = 'fechada', contrato_id = ? WHERE id = ?`).run(novo.id, id)
    return obterContrato(db, novo.id)!
  })()
}

/**
 * Quadro: cotações de clientes fora da Lixeira. Abertas por retorno (sem data por último) e criação;
 * fechadas e perdidas, as mais recentes primeiro. Filtros opcionais (todos juntos): nome do cliente, etapa, produto, origem,
 * seguradora (de algum PDF da cotação ou do contrato em que fechou) e retorno (atrasado: antes de hoje; pendente: hoje ou antes).
 */
export function listarCotacoes(db: Db, hoje: string, filtro: FiltroCotacoes = {}): ItemCotacao[] {
  const linhas = db.prepare(
    `SELECT q.*, cl.nome AS cliente_nome FROM cotacoes q JOIN clientes cl ON cl.id = q.cliente_id
      WHERE cl.apagado_em IS NULL`
  ).all() as (Linha & { cliente_nome: string })[]
  const seg = filtro.seguradora ? nomeNormalizado(filtro.seguradora) : ''
  const seguradorasDe = db.prepare(
    `SELECT seguradora FROM documentos WHERE cotacao_id = ?
     UNION SELECT c.seguradora FROM cotacoes q JOIN contratos c ON c.id = q.contrato_id WHERE q.id = ?`
  )
  const itens = linhas.map((l): ItemCotacao => {
    const c = paraCotacao(l)
    return { ...c, clienteNome: l.cliente_nome, atrasada: ABERTAS.includes(c.etapa) && c.retornarEm !== null && c.retornarEm < hoje }
  }).filter((i) => {
    if (filtro.etapa === 'aberta' ? !ABERTAS.includes(i.etapa) : filtro.etapa && i.etapa !== filtro.etapa) return false
    if (filtro.produto && i.produto !== filtro.produto) return false
    if (filtro.origem && i.origem !== filtro.origem) return false
    if (filtro.texto && !contemTexto(i.clienteNome, filtro.texto)) return false
    if (filtro.retorno === 'atrasado' && !i.atrasada) return false
    if (filtro.retorno === 'pendente' && !(ABERTAS.includes(i.etapa) && i.retornarEm !== null && i.retornarEm <= hoje)) return false
    if (seg && !(seguradorasDe.all(i.id, i.id) as { seguradora: string | null }[]).some((r) => nomeNormalizado(r.seguradora ?? '') === seg)) return false
    return true
  })
  const abertas = itens.filter((i) => ABERTAS.includes(i.etapa)).sort((a, b) => {
    if (a.retornarEm !== b.retornarEm) {
      if (a.retornarEm === null) return 1
      if (b.retornarEm === null) return -1
      return a.retornarEm < b.retornarEm ? -1 : 1
    }
    return a.criadoEm.localeCompare(b.criadoEm) || a.id - b.id
  })
  const encerradas = itens.filter((i) => !ABERTAS.includes(i.etapa))
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.id - a.id)
  return [...abertas, ...encerradas]
}

export { listarDocumentosCotacao } from './documentos'
