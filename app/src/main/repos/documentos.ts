import type { Db } from '../banco'
import type { Documento, TipoDocumento } from '@/shared/tipos'

interface Linha {
  id: number
  cliente_id: number
  contrato_id: number | null
  cotacao_id: number | null
  sinistro_id: number | null
  tipo: TipoDocumento
  caminho_relativo: string
  nome_original: string
  data: string | null
  seguradora: string | null
  criado_em: string
}

const COLUNAS = 'id, cliente_id, contrato_id, cotacao_id, sinistro_id, tipo, caminho_relativo, nome_original, data, seguradora, criado_em'

const paraDocumento = (l: Linha): Documento => ({
  id: l.id, clienteId: l.cliente_id, contratoId: l.contrato_id, cotacaoId: l.cotacao_id, sinistroId: l.sinistro_id, tipo: l.tipo,
  caminhoRelativo: l.caminho_relativo, nomeOriginal: l.nome_original, data: l.data,
  seguradora: l.seguradora, criadoEm: l.criado_em
})

export function inserirDocumento(
  db: Db,
  d: Omit<Documento, 'id' | 'cotacaoId' | 'sinistroId'> & { cotacaoId?: number | null; sinistroId?: number | null }
): Documento {
  const r = db.prepare(
    `INSERT INTO documentos (cliente_id, contrato_id, cotacao_id, sinistro_id, tipo, caminho_relativo, nome_original, data, seguradora, criado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(d.clienteId, d.contratoId, d.cotacaoId ?? null, d.sinistroId ?? null, d.tipo, d.caminhoRelativo, d.nomeOriginal, d.data, d.seguradora, d.criadoEm)
  return obterDocumento(db, Number(r.lastInsertRowid))!
}

export function obterDocumento(db: Db, id: number): Documento | null {
  const l = db.prepare(`SELECT ${COLUNAS} FROM documentos WHERE id = ?`).get(id) as Linha | undefined
  return l ? paraDocumento(l) : null
}

/** Mais recentes primeiro (pela data do documento e depois pela ordem de entrada). */
export function listarDocumentos(db: Db, clienteId: number): Documento[] {
  const linhas = db.prepare(
    `SELECT ${COLUNAS} FROM documentos WHERE cliente_id = ? ORDER BY data DESC, id DESC`
  ).all(clienteId) as Linha[]
  return linhas.map(paraDocumento)
}

/** PDFs ligados a uma cotação (continuam ligados a ela depois de fechada). */
export function listarDocumentosCotacao(db: Db, cotacaoId: number): Documento[] {
  const linhas = db.prepare(
    `SELECT ${COLUNAS} FROM documentos WHERE cotacao_id = ? ORDER BY data DESC, id DESC`
  ).all(cotacaoId) as Linha[]
  return linhas.map(paraDocumento)
}

/** PDFs ligados a um sinistro. */
export function listarDocumentosSinistro(db: Db, sinistroId: number): Documento[] {
  const linhas = db.prepare(
    `SELECT ${COLUNAS} FROM documentos WHERE sinistro_id = ? ORDER BY data DESC, id DESC`
  ).all(sinistroId) as Linha[]
  return linhas.map(paraDocumento)
}

/** Caminhos já gravados cujo diretório é `prefixo` (com "/" no fim), para evitar nomes repetidos. */
export function nomesNoDiretorio(db: Db, prefixo: string): string[] {
  const linhas = db.prepare(
    'SELECT caminho_relativo FROM documentos WHERE substr(lower(caminho_relativo), 1, ?) = lower(?)'
  ).all(prefixo.length, prefixo) as { caminho_relativo: string }[]
  return linhas.map((l) => l.caminho_relativo.slice(prefixo.length)).filter((n) => !n.includes('/'))
}
