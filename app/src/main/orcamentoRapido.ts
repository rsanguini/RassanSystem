import { basename } from 'node:path'
import { anexarPdf } from './arquivos'
import type { Db } from './banco'
import { criarCliente, obterCliente } from './repos/clientes'
import { criarCotacao } from './repos/cotacoes'
import { dataISOValida } from '@/shared/data'
import { nomeNormalizado } from '@/shared/dominio'
import {
  ORIGENS_COTACAO, PRODUTOS, type NovoOrcamentoRapido, type OrigemCotacao, type Produto, type ResultadoOrcamentoRapido,
  type ResultadoSugestoes, type SugestaoCliente
} from '@/shared/tipos'

export class ValidacaoOrcamento extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoOrcamento'
    Object.setPrototypeOf(this, ValidacaoOrcamento.prototype)
  }
}

const MAX_SUGESTOES = 8
const ORIGEM_PADRAO: OrigemCotacao = 'whatsapp'
const nomeLimpo = (n: string) => n.trim().replace(/\s+/g, ' ')

/** Clientes fora da Lixeira cujo nome contém o texto (sem acento nem caixa). Exatos primeiro, depois quem começa com o texto. */
export function sugerirClientes(db: Db, texto: string): ResultadoSugestoes {
  const q = nomeNormalizado(typeof texto === 'string' ? texto : '')
  if (!q) return { sugestoes: [], naLixeira: false }
  const linhas = db.prepare('SELECT id, nome, documento, apagado_em FROM clientes ORDER BY id').all() as {
    id: number; nome: string; documento: string | null; apagado_em: string | null
  }[]
  const naLixeira = linhas.some((l) => l.apagado_em !== null && nomeNormalizado(l.nome) === q)
  const achados = linhas
    .filter((l) => l.apagado_em === null)
    .map((l) => ({ l, n: nomeNormalizado(l.nome) }))
    .filter((x) => x.n.includes(q))
    .sort((a, b) => {
      const rank = (x: { n: string }) => (x.n === q ? 0 : x.n.startsWith(q) ? 1 : 2)
      return rank(a) - rank(b) || a.n.localeCompare(b.n, 'pt-BR') || a.l.id - b.l.id
    })
    .slice(0, MAX_SUGESTOES)
  const produtoDe = (id: number): Produto | null => {
    const c = db.prepare('SELECT produto FROM cotacoes WHERE cliente_id = ? ORDER BY id DESC LIMIT 1').get(id) as { produto: Produto } | undefined
    if (c) return c.produto
    const k = db.prepare('SELECT produto FROM contratos WHERE cliente_id = ? ORDER BY id DESC LIMIT 1').get(id) as { produto: Produto } | undefined
    return k?.produto ?? null
  }
  const sugestoes: SugestaoCliente[] = achados.map(({ l, n }) => ({
    id: l.id, nome: l.nome, documento: l.documento, produto: produtoDe(l.id), exato: n === q
  }))
  return { sugestoes, naLixeira }
}

/**
 * Fluxo único do "Novo orçamento": acha ou cria o cliente (só com o nome), cria a cotação "nova" e copia cada PDF para
 * <Cliente>/Cotações. `d.pdfs` são CAMINHOS (o ipc troca os códigos de uso único por caminhos; o renderer nunca manda caminho).
 *
 * - Cliente novo + cotação: uma transação (ou fica tudo, ou nada).
 * - Nome igual ao de um cliente existente (fora da Lixeira) só cria outro com `criarOutro`; senão recusa, nunca duplica em silêncio.
 *   Cliente da Lixeira com o mesmo nome nunca é reutilizado.
 * - PDFs são cópias (os originais não são tocados). Falha em um PDF não desfaz a cotação: vai para `falhas`.
 */
export async function criarOrcamentoRapido(db: Db, raizClientes: string, d: NovoOrcamentoRapido, hoje: string): Promise<ResultadoOrcamentoRapido> {
  if (!dataISOValida(hoje)) throw new ValidacaoOrcamento('Data de hoje inválida.')
  if (!d || typeof d !== 'object') throw new ValidacaoOrcamento('Pedido inválido.')
  const temId = d.clienteId !== undefined && d.clienteId !== null
  const nome = typeof d.nome === 'string' ? nomeLimpo(d.nome) : ''
  if (temId && !Number.isInteger(d.clienteId)) throw new ValidacaoOrcamento('Cliente não encontrado.')
  if (!temId && !nome) throw new ValidacaoOrcamento('Informe o nome do cliente.')
  if (!PRODUTOS.some((p) => p.id === d.produto)) throw new ValidacaoOrcamento('Escolha o produto.')
  const origem = d.origem ?? ORIGEM_PADRAO
  if (!Object.hasOwn(ORIGENS_COTACAO, origem)) throw new ValidacaoOrcamento('Escolha a origem da cotação.')
  const seguradora = typeof d.seguradora === 'string' ? d.seguradora.trim() : ''
  const pdfs = Array.isArray(d.pdfs) ? [...new Set(d.pdfs.filter((p) => typeof p === 'string' && p))] : []
  if (pdfs.length === 0) throw new ValidacaoOrcamento('Anexe pelo menos um PDF.')

  if (!temId && d.criarOutro !== true) {
    const q = nomeNormalizado(nome)
    const iguais = (db.prepare('SELECT nome FROM clientes WHERE apagado_em IS NULL').all() as { nome: string }[])
      .some((c) => nomeNormalizado(c.nome) === q)
    if (iguais) {
      throw new ValidacaoOrcamento('Já existe cliente com este nome. Use o existente ou escolha criar outro com o mesmo nome.')
    }
  }

  const { clienteId, cotacaoId, criado } = db.transaction(() => {
    const criado = !temId
    const clienteId = temId ? (d.clienteId as number) : criarCliente(db, { tipo: 'pessoa', nome }, hoje).id
    if (temId && !obterCliente(db, clienteId)) throw new ValidacaoOrcamento('Cliente não encontrado.')
    const cot = criarCotacao(db, { clienteId, produto: d.produto as Produto, origem }, hoje) // recusa cliente na Lixeira
    return { clienteId, cotacaoId: cot.id, criado }
  })()

  let anexados = 0
  const falhas: ResultadoOrcamentoRapido['falhas'] = []
  for (const origemPdf of pdfs) {
    try {
      await anexarPdf(db, raizClientes, { clienteId, cotacaoId, origem: origemPdf, tipo: 'cotacao', data: hoje, seguradora })
      anexados++
    } catch (e) {
      falhas.push({ nome: basename(origemPdf), motivo: e instanceof Error && e.message ? e.message : 'Não foi possível copiar o arquivo.' })
    }
  }
  return { clienteId, clienteNome: obterCliente(db, clienteId)!.nome, clienteCriado: criado, cotacaoId, produto: d.produto as Produto, anexados, falhas }
}
