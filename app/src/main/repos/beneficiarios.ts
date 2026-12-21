import type { Db } from '../banco'
import { lerPremio } from '@/shared/campos'
import { dataISOValida } from '@/shared/data'
import type { Beneficiario, EdicaoBeneficiario, NovoBeneficiario } from '@/shared/tipos'

export class ValidacaoBeneficiario extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoBeneficiario'
    Object.setPrototypeOf(this, ValidacaoBeneficiario.prototype)
  }
}

interface Linha {
  id: number; contrato_id: number; nome: string; nascimento: string | null
  parentesco: string | null; entrada: string | null; saida: string | null; valor_mensal: number | null
}

const paraBeneficiario = (l: Linha): Beneficiario => ({
  id: l.id, contratoId: l.contrato_id, nome: l.nome, nascimento: l.nascimento,
  parentesco: l.parentesco, entrada: l.entrada, saida: l.saida, valorMensal: l.valor_mensal
})

/**
 * Mensalidade por vida, em reais: número maior que zero com até 2 casas, ou texto brasileiro ("1.234,56", via lerPremio).
 * Vazio/null/undefined = sem valor (null).
 */
export function lerValorMensal(v: unknown): number | null {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return null
  const n = typeof v === 'string' ? lerPremio(v) : v
  const ok = typeof n === 'number' && Number.isFinite(n) && n > 0 && Math.abs(Math.round(n * 100) - n * 100) < 1e-6
  if (!ok) throw new ValidacaoBeneficiario('Mensalidade: informe um valor maior que zero, com até 2 casas (ex.: 450,90).')
  return Math.round((n as number) * 100) / 100
}

function historico(db: Db, contratoId: number, evento: string, em: string, detalhe: string) {
  db.prepare('INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES (?, ?, ?, ?, ?)').run(
    'contrato', contratoId, evento, detalhe, em
  )
}

/** Só planos de saúde têm beneficiários. A entrada padrão é o início do contrato, ou `hoje`. */
export function adicionarBeneficiario(db: Db, contratoId: number, b: NovoBeneficiario, hoje: string): void {
  const nome = (b.nome ?? '').trim()
  if (!nome) throw new ValidacaoBeneficiario('Informe o nome do beneficiário.')
  for (const [rot, v] of [['Nascimento', b.nascimento], ['Entrada', b.entrada]] as const) {
    if (v && !dataISOValida(v)) throw new ValidacaoBeneficiario(`${rot}: data inválida.`)
  }
  const valor = lerValorMensal(b.valorMensal)
  db.transaction(() => {
    const c = db.prepare('SELECT produto, inicio FROM contratos WHERE id = ?').get(contratoId) as
      { produto: string; inicio: string } | undefined
    if (!c) throw new ValidacaoBeneficiario('Contrato não encontrado.')
    if (c.produto !== 'convenios_saude') {
      throw new ValidacaoBeneficiario('Só planos de saúde têm beneficiários.')
    }
    const entrada = b.entrada || c.inicio || hoje
    db.prepare(
      'INSERT INTO beneficiarios (contrato_id, nome, nascimento, parentesco, entrada, valor_mensal) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(contratoId, nome, b.nascimento || null, b.parentesco?.trim() || null, entrada, valor)
    historico(db, contratoId, 'beneficiario_adicionado', hoje, nome)
  })()
}

export function darSaidaBeneficiario(db: Db, id: number, data: string): void {
  if (!dataISOValida(data)) throw new ValidacaoBeneficiario('Data de saída inválida.')
  db.transaction(() => {
    const l = db.prepare('SELECT contrato_id, nome, entrada, saida FROM beneficiarios WHERE id = ?').get(id) as
      { contrato_id: number; nome: string; entrada: string | null; saida: string | null } | undefined
    if (!l) throw new ValidacaoBeneficiario('Beneficiário não encontrado.')
    if (l.saida) throw new ValidacaoBeneficiario('Este beneficiário já tem data de saída.')
    if (l.entrada && data < l.entrada) {
      throw new ValidacaoBeneficiario('A saída não pode ser antes da entrada.')
    }
    db.prepare('UPDATE beneficiarios SET saida = ? WHERE id = ?').run(data, id)
    historico(db, l.contrato_id, 'beneficiario_saida', data, l.nome)
  })()
}

/**
 * Corrige os dados de um beneficiário. Campo ausente fica como está; null ou '' limpa (o nome não pode ficar vazio).
 * A saída só se corrige aqui (registrar a saída é darSaidaBeneficiario). Saída nunca antes da entrada. Grava histórico.
 */
export function atualizarBeneficiario(db: Db, id: number, e: EdicaoBeneficiario, hoje: string): void {
  if (!e || typeof e !== 'object') throw new ValidacaoBeneficiario('Dados inválidos.')
  for (const k of ['nome', 'nascimento', 'parentesco', 'entrada', 'saida'] as const) {
    const v = e[k]
    if (v !== undefined && v !== null && typeof v !== 'string') throw new ValidacaoBeneficiario('Dados inválidos.')
  }
  const datas = [['Nascimento', e.nascimento], ['Entrada', e.entrada], ['Saída', e.saida]] as const
  for (const [rot, v] of datas) {
    if (v !== undefined && v !== null && v !== '' && !dataISOValida(v)) throw new ValidacaoBeneficiario(`${rot}: data inválida.`)
  }
  const valor = e.valorMensal === undefined ? undefined : lerValorMensal(e.valorMensal)
  db.transaction(() => {
    const l = db.prepare('SELECT * FROM beneficiarios WHERE id = ?').get(id) as Linha | undefined
    if (!l) throw new ValidacaoBeneficiario('Beneficiário não encontrado.')
    const vazio = (v: string | null | undefined, atual: string | null) => (v === undefined ? atual : v?.trim() || null)
    const nome = e.nome === undefined ? l.nome : (e.nome ?? '').trim()
    if (!nome) throw new ValidacaoBeneficiario('Informe o nome do beneficiário.')
    const entrada = vazio(e.entrada, l.entrada)
    const saida = vazio(e.saida, l.saida)
    if (entrada && saida && saida < entrada) throw new ValidacaoBeneficiario('A saída não pode ser antes da entrada.')
    db.prepare(
      'UPDATE beneficiarios SET nome = ?, nascimento = ?, parentesco = ?, entrada = ?, saida = ?, valor_mensal = ? WHERE id = ?'
    ).run(nome, vazio(e.nascimento, l.nascimento), vazio(e.parentesco, l.parentesco), entrada, saida,
      valor === undefined ? l.valor_mensal : valor, id)
    historico(db, l.contrato_id, 'beneficiario_alterado', hoje, nome)
  })()
}

/** Ativo em `hoje`: entrou até hoje (sem entrada também conta) e não saiu, ou sai depois de hoje. */
export const SQL_VIDA_ATIVA = '(b.entrada IS NULL OR b.entrada <= @hoje) AND (b.saida IS NULL OR b.saida > @hoje)'

/** Sem `hoje` (uso antigo): quem tem data de saída não conta. Com `hoje`: regra de SQL_VIDA_ATIVA. */
export function vidasAtivas(db: Db, contratoId: number, hoje?: string): number {
  const r = (hoje
    ? db.prepare(`SELECT COUNT(*) AS n FROM beneficiarios b WHERE b.contrato_id = @id AND ${SQL_VIDA_ATIVA}`).get({ id: contratoId, hoje })
    : db.prepare('SELECT COUNT(*) AS n FROM beneficiarios WHERE contrato_id = ? AND saida IS NULL').get(contratoId)) as { n: number }
  return r.n
}

/** Ativos primeiro, depois os que saíram; por nome. */
export function listarBeneficiarios(db: Db, contratoId: number): Beneficiario[] {
  const linhas = db.prepare('SELECT * FROM beneficiarios WHERE contrato_id = ?').all(contratoId) as Linha[]
  return linhas.map(paraBeneficiario).sort(
    (a, b) => Number(a.saida !== null) - Number(b.saida !== null) ||
      a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }) || a.id - b.id)
}
