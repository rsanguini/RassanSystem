import type { Db } from '../banco'
import {
  CONTATO_PROVISORIO, erroDocumento, erroEmail, erroTelefone, mascaraDocumento, mascaraTelefone, semContato
} from '@/shared/campos'
import { diasParaVencer, faixaVencimento } from '@/shared/dominio'
import type { Cliente, FiltroClientes, NovoCliente, ResumoCliente } from '@/shared/tipos'

export class ValidacaoCliente extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoCliente'
    Object.setPrototypeOf(this, ValidacaoCliente.prototype)
  }
}

interface Linha {
  id: number
  nome: string
  tipo: 'pessoa' | 'empresa'
  documento: string | null
  telefone: string | null
  email: string | null
  observacao: string | null
  criado_em: string
  apagado_em: string | null
}

const COLUNAS = 'id, nome, tipo, documento, telefone, email, observacao, criado_em, apagado_em'

const paraCliente = (l: Linha): Cliente => ({
  id: l.id, nome: l.nome, tipo: l.tipo, documento: l.documento, telefone: l.telefone,
  email: l.email, observacao: l.observacao, criadoEm: l.criado_em, apagadoEm: l.apagado_em
})

const soDigitos = (s: string) => s.replace(/\D/g, '')
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const normPlaca = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const vazioNulo = (s?: string) => (s && s.trim() ? s.trim() : null)

/** `anterior`: o que já está guardado (edição). Campo que não mudou não é revalidado: dado legado ou importado abre e salva. */
function validar(d: NovoCliente, anterior?: Cliente | null, confiavel = false) {
  const nome = (d.nome ?? '').trim()
  if (!nome) throw new ValidacaoCliente('Informe o nome.')
  if (d.tipo !== 'pessoa' && d.tipo !== 'empresa') throw new ValidacaoCliente('Informe se é pessoa ou empresa.')
  let telefone = vazioNulo(d.telefone)
  let email = vazioNulo(d.email)
  let documento = vazioNulo(d.documento)

  if (!confiavel) {
    if (telefone && telefone !== anterior?.telefone) {
      const e = erroTelefone(telefone)
      if (e) throw new ValidacaoCliente(e)
      telefone = mascaraTelefone(telefone)
    }
    if (email && email !== anterior?.email) {
      const e = erroEmail(email)
      if (e) throw new ValidacaoCliente(e)
    }
    if (documento && (documento !== anterior?.documento || d.tipo !== anterior?.tipo)) {
      const e = erroDocumento(documento, d.tipo)
      if (e) throw new ValidacaoCliente(e)
      documento = mascaraDocumento(documento, d.tipo)
    }
  }
  return {
    nome, tipo: d.tipo, telefone, email, documento,
    documentoDigitos: documento ? soDigitos(documento) || null : null,
    observacao: vazioNulo(d.observacao)
  }
}

function historico(db: Db, id: number, evento: string, em: string, detalhe: string | null = null) {
  db.prepare('INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES (?, ?, ?, ?, ?)').run(
    'cliente', id, evento, detalhe, em
  )
}

export function obterCliente(db: Db, id: number): Cliente | null {
  const l = db.prepare(`SELECT ${COLUNAS} FROM clientes WHERE id = ?`).get(id) as Linha | undefined
  return l ? paraCliente(l) : null
}

/**
 * `hoje` vira a data de criação. Só o nome é obrigatório (contato é opcional: quem não tem ganha o selo "sem contato"); documento repetido NÃO é erro (ver achaDuplicado).
 * Telefone, e-mail e CPF/CNPJ, quando preenchidos, têm de estar completos e válidos; são guardados já formatados.
 * `opcoes.importacao`: caminho confiável do importador, que grava o contato provisório (CONTATO_PROVISORIO).
 */
export function criarCliente(db: Db, d: NovoCliente, hoje: string, opcoes: { importacao?: boolean } = {}): Cliente {
  if (opcoes.importacao && d.telefone !== CONTATO_PROVISORIO) throw new ValidacaoCliente('Importação só grava o contato provisório.')
  const v = validar(d, null, opcoes.importacao === true)
  return db.transaction(() => {
    const r = db.prepare(
      `INSERT INTO clientes (nome, tipo, documento, documento_digitos, telefone, email, observacao, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(v.nome, v.tipo, v.documento, v.documentoDigitos, v.telefone, v.email, v.observacao, hoje)
    const id = Number(r.lastInsertRowid)
    historico(db, id, 'criado', hoje)
    return obterCliente(db, id)!
  })()
}

export function atualizarCliente(db: Db, id: number, d: NovoCliente, hoje: string): Cliente {
  const v = validar(d, obterCliente(db, id))
  return db.transaction(() => {
    const r = db.prepare(
      `UPDATE clientes SET nome=?, tipo=?, documento=?, documento_digitos=?, telefone=?, email=?, observacao=?
       WHERE id=?`
    ).run(v.nome, v.tipo, v.documento, v.documentoDigitos, v.telefone, v.email, v.observacao, id)
    if (r.changes === 0) throw new ValidacaoCliente('Cliente não encontrado.')
    historico(db, id, 'atualizado', hoje)
    return obterCliente(db, id)!
  })()
}

/** Outro cliente (fora da Lixeira) com os mesmos dígitos de CPF/CNPJ. `ignorarId` serve para a edição. */
export function achaDuplicado(db: Db, doc: string, ignorarId?: number): Cliente | null {
  const digitos = soDigitos(doc ?? '')
  if (!digitos) return null
  const l = db.prepare(
    `SELECT ${COLUNAS} FROM clientes
     WHERE documento_digitos = ? AND apagado_em IS NULL AND id <> ? ORDER BY id LIMIT 1`
  ).get(digitos, ignorarId ?? -1) as Linha | undefined
  return l ? paraCliente(l) : null
}

export function buscarClientes(db: Db, f: FiltroClientes, hoje: string): ResumoCliente[] {
  const linhas = db.prepare(
    `SELECT id, nome, tipo, documento, documento_digitos, telefone, email FROM clientes
     WHERE apagado_em IS NULL ${f.tipo ? 'AND tipo = ?' : ''}`
  ).all(...(f.tipo ? [f.tipo] : [])) as (Pick<Linha, 'id' | 'nome' | 'tipo' | 'documento' | 'telefone' | 'email'> & {
    documento_digitos: string | null
  })[]

  const contratos = db.prepare(
    `SELECT cliente_id, fim, situacao, CASE WHEN json_valid(campos_produto) THEN json_extract(campos_produto, '$.placa') END AS placa FROM contratos`
  ).all() as { cliente_id: number; fim: string; situacao: string; placa: string | null }[]
  const fims = new Map<number, string[]>()
  const placas = new Map<number, string[]>()
  for (const c of contratos) {
    if (c.situacao === 'ativo') fims.set(c.cliente_id, [...(fims.get(c.cliente_id) ?? []), c.fim])
    if (typeof c.placa === 'string' && c.placa) placas.set(c.cliente_id, [...(placas.get(c.cliente_id) ?? []), normPlaca(c.placa)])
  }

  const texto = semAcento((f.texto ?? '').trim())
  const soNumerico = /^[\d.\-/\s]+$/.test(texto)
  const qDigitos = soNumerico ? soDigitos(texto) : ''
  const qPlaca = normPlaca(texto)

  const lista: ResumoCliente[] = []
  for (const l of linhas) {
    const meusFims = (fims.get(l.id) ?? []).sort()
    if (f.vence30 && !meusFims.some((fim) => { const d = diasParaVencer(fim, hoje); return d >= 0 && d <= 30 })) continue
    if (texto) {
      const acha =
        semAcento(l.nome).includes(texto) ||
        semAcento(l.documento ?? '').includes(texto) ||
        (qDigitos !== '' && (l.documento_digitos ?? '').includes(qDigitos)) ||
        (qPlaca !== '' && (placas.get(l.id) ?? []).some((p) => p.includes(qPlaca)))
      if (!acha) continue
    }
    const proximo = meusFims[0] ?? null
    lista.push({
      id: l.id, nome: l.nome, tipo: l.tipo, documento: l.documento, telefone: l.telefone,
      semContato: semContato(l.telefone, l.email),
      proximoVencimento: proximo, faixa: proximo ? faixaVencimento(diasParaVencer(proximo, hoje)) : null
    })
  }
  return lista.sort(
    (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }) || a.id - b.id
  )
}
