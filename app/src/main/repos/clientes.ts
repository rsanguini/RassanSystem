import type { Db } from '../banco'
import {
  CONTATO_PROVISORIO, documentoParcial, erroDocumento, erroEmail, erroTelefone, mascaraDocumento, mascaraTelefone, semContato
} from '@/shared/campos'
import { diasParaVencer, faixaVencimento, nomeNormalizado } from '@/shared/dominio'
import type { Cliente, FiltroClientes, NovoCliente, Produto, ResultadoBuscaRapida, ResumoCliente } from '@/shared/tipos'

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

const texto_numerico = /^[\d.\-/\s()+]+$/

/**
 * Clientes fora da Lixeira, por nome. Todos os filtros são opcionais e se somam (E).
 * - `texto`: nome, e-mail, CPF/CNPJ (com ou sem pontuação), telefone (só dígitos, com DDD ou +55) e placa; sem acento nem caixa.
 * - `produto`, `seguradora` e `situacaoContrato` valem para o MESMO contrato. "Vencendo" (0 a 30 dias) e "vencido" ignoram contrato
 *   que já tem vigência seguinte (renovado). `vence30` é o mesmo que `situacaoContrato: 'vencendo'`.
 */
export function buscarClientes(db: Db, f: FiltroClientes, hoje: string): ResumoCliente[] {
  const linhas = db.prepare(
    `SELECT id, nome, tipo, documento, documento_digitos, telefone, email FROM clientes
     WHERE apagado_em IS NULL ${f.tipo ? 'AND tipo = ?' : ''}`
  ).all(...(f.tipo ? [f.tipo] : [])) as (Pick<Linha, 'id' | 'nome' | 'tipo' | 'documento' | 'telefone' | 'email'> & {
    documento_digitos: string | null
  })[]

  const contratos = db.prepare(
    `SELECT c.cliente_id, c.produto, c.seguradora, c.fim, c.situacao,
            EXISTS (SELECT 1 FROM contratos s WHERE s.renovado_de = c.id) AS renovado,
            CASE WHEN json_valid(c.campos_produto) THEN json_extract(c.campos_produto, '$.placa') END AS placa
       FROM contratos c`
  ).all() as {
    cliente_id: number; produto: string; seguradora: string; fim: string; situacao: 'ativo' | 'cancelado'
    renovado: number; placa: string | null
  }[]
  const doCliente = new Map<number, typeof contratos>()
  for (const c of contratos) doCliente.set(c.cliente_id, [...(doCliente.get(c.cliente_id) ?? []), c])

  const situacao = f.situacaoContrato ?? (f.vence30 ? 'vencendo' : undefined)
  const seguradora = f.seguradora ? nomeNormalizado(f.seguradora) : ''
  const filtraContrato = Boolean(f.produto || seguradora || situacao)
  const casaContrato = (c: (typeof contratos)[number]): boolean => {
    if (f.produto && c.produto !== f.produto) return false
    if (seguradora && nomeNormalizado(c.seguradora) !== seguradora) return false
    const dias = diasParaVencer(c.fim, hoje)
    switch (situacao) {
      case 'ativo': return c.situacao === 'ativo' && dias >= 0
      case 'vencendo': return c.situacao === 'ativo' && !c.renovado && dias >= 0 && dias <= 30
      case 'vencido': return c.situacao === 'ativo' && !c.renovado && dias < 0
      case 'cancelado': return c.situacao === 'cancelado'
      default: return true
    }
  }

  const q = nomeNormalizado(f.texto ?? '')
  const qDigitos = q && texto_numerico.test(q) ? soDigitos(q) : ''
  const qPlaca = normPlaca(q)

  const lista: ResumoCliente[] = []
  for (const l of linhas) {
    const meus = doCliente.get(l.id) ?? []
    if (filtraContrato && !meus.some(casaContrato)) continue
    if (f.semContato && !semContato(l.telefone, l.email)) continue
    if (q) {
      const acha =
        nomeNormalizado(l.nome).includes(q) ||
        nomeNormalizado(l.documento ?? '').includes(q) ||
        nomeNormalizado(l.email ?? '').includes(q) ||
        (qDigitos !== '' && ((l.documento_digitos ?? '').includes(qDigitos) || soDigitos(l.telefone ?? '').includes(qDigitos))) ||
        (qPlaca !== '' && meus.some((c) => typeof c.placa === 'string' && normPlaca(c.placa).includes(qPlaca)))
      if (!acha) continue
    }
    const fims = meus.filter((c) => c.situacao === 'ativo').map((c) => c.fim).sort()
    const proximo = fims[0] ?? null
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

export const MAX_BUSCA_RAPIDA = 8

/** Busca do topo do programa: até 8 clientes (mesmas regras de texto de buscarClientes), documento parcial e produtos ativos. */
export function buscaRapida(db: Db, texto: string, hoje: string): ResultadoBuscaRapida[] {
  if (typeof texto !== 'string' || !texto.trim()) return []
  const achados = buscarClientes(db, { texto }, hoje).slice(0, MAX_BUSCA_RAPIDA)
  const produtosDe = db.prepare(`SELECT produto FROM contratos WHERE cliente_id = ? AND situacao = 'ativo' ORDER BY id`)
  return achados.map((c) => ({
    id: c.id,
    nome: c.nome,
    documento: c.documento ? documentoParcial(c.documento) || null : null,
    produtos: [...new Set((produtosDe.all(c.id) as { produto: Produto }[]).map((p) => p.produto))]
  }))
}
