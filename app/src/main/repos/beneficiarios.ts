import type { Db } from '../banco'
import { dataISOValida } from '@/shared/data'
import type { Beneficiario, NovoBeneficiario } from '@/shared/tipos'

export class ValidacaoBeneficiario extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ValidacaoBeneficiario'
    Object.setPrototypeOf(this, ValidacaoBeneficiario.prototype)
  }
}

interface Linha {
  id: number; contrato_id: number; nome: string; nascimento: string | null
  parentesco: string | null; entrada: string | null; saida: string | null
}

const paraBeneficiario = (l: Linha): Beneficiario => ({
  id: l.id, contratoId: l.contrato_id, nome: l.nome, nascimento: l.nascimento,
  parentesco: l.parentesco, entrada: l.entrada, saida: l.saida
})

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
  db.transaction(() => {
    const c = db.prepare('SELECT produto, inicio FROM contratos WHERE id = ?').get(contratoId) as
      { produto: string; inicio: string } | undefined
    if (!c) throw new ValidacaoBeneficiario('Contrato não encontrado.')
    if (c.produto !== 'convenios_saude') {
      throw new ValidacaoBeneficiario('Só planos de saúde têm beneficiários.')
    }
    const entrada = b.entrada || c.inicio || hoje
    db.prepare(
      'INSERT INTO beneficiarios (contrato_id, nome, nascimento, parentesco, entrada) VALUES (?, ?, ?, ?, ?)'
    ).run(contratoId, nome, b.nascimento || null, b.parentesco?.trim() || null, entrada)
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

/** Quem tem data de saída não conta. */
export function vidasAtivas(db: Db, contratoId: number): number {
  const r = db.prepare('SELECT COUNT(*) AS n FROM beneficiarios WHERE contrato_id = ? AND saida IS NULL').get(contratoId) as
    { n: number }
  return r.n
}

/** Ativos primeiro, depois os que saíram; por nome. */
export function listarBeneficiarios(db: Db, contratoId: number): Beneficiario[] {
  const linhas = db.prepare('SELECT * FROM beneficiarios WHERE contrato_id = ?').all(contratoId) as Linha[]
  return linhas.map(paraBeneficiario).sort(
    (a, b) => Number(a.saida !== null) - Number(b.saida !== null) ||
      a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }) || a.id - b.id)
}
