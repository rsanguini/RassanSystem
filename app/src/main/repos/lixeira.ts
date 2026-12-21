import type { Db } from '../banco'
import { contemTexto, diasParaVencer } from '@/shared/dominio'
import { DIAS_LIXEIRA, type FiltroLixeira, type ItemLixeira } from '@/shared/tipos'

function historico(db: Db, id: number, evento: string, em: string) {
  db.prepare('INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES (?, ?, ?, NULL, ?)').run(
    'cliente', id, evento, em
  )
}

export function moverParaLixeira(db: Db, id: number, hoje: string): void {
  db.transaction(() => {
    const r = db.prepare('UPDATE clientes SET apagado_em = ? WHERE id = ? AND apagado_em IS NULL').run(hoje, id)
    if (r.changes > 0) historico(db, id, 'movido_lixeira', hoje)
  })()
}

export function restaurarCliente(db: Db, id: number, hoje: string): void {
  db.transaction(() => {
    const r = db.prepare('UPDATE clientes SET apagado_em = NULL WHERE id = ? AND apagado_em IS NOT NULL').run(id)
    if (r.changes > 0) historico(db, id, 'restaurado', hoje)
  })()
}

/** Quem está na Lixeira, os mais perto de sumir primeiro. `filtro.texto` procura pelo nome (sem acento nem caixa). */
export function listarLixeira(db: Db, hoje: string, filtro: FiltroLixeira = {}): ItemLixeira[] {
  const linhas = db.prepare(
    'SELECT id, nome, tipo, apagado_em FROM clientes WHERE apagado_em IS NOT NULL'
  ).all() as { id: number; nome: string; tipo: 'pessoa' | 'empresa'; apagado_em: string }[]
  return linhas
    .filter((l) => !filtro.texto || contemTexto(l.nome, filtro.texto))
    .map((l) => ({
      id: l.id, nome: l.nome, tipo: l.tipo, apagadoEm: l.apagado_em,
      diasRestantes: DIAS_LIXEIRA - diasParaVencer(hoje, l.apagado_em)
    }))
    .sort((a, b) => a.diasRestantes - b.diasRestantes || a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }))
}

/**
 * Remove de verdade quem está na Lixeira há MAIS de 90 dias (o 90º dia ainda fica). Roda só no início
 * do programa (logo depois do login), nunca em temporizador. As chaves estrangeiras não têm cascata,
 * então os dependentes são apagados explicitamente, tudo numa transação. Arquivos PDF no disco não são tocados.
 */
export function esvaziarVencidos(db: Db, hoje: string): number {
  const candidatos = db.prepare('SELECT id, apagado_em FROM clientes WHERE apagado_em IS NOT NULL').all() as {
    id: number
    apagado_em: string
  }[]
  const ids = candidatos.filter((c) => diasParaVencer(hoje, c.apagado_em) > DIAS_LIXEIRA).map((c) => c.id)
  if (ids.length === 0) return 0
  db.transaction(() => {
    for (const id of ids) {
      const contratos = `(SELECT id FROM contratos WHERE cliente_id = ${id})`
      db.exec(`
        DELETE FROM historico WHERE (entidade = 'cliente' AND entidade_id = ${id})
          OR (entidade = 'contrato' AND entidade_id IN ${contratos});
        DELETE FROM documentos WHERE cliente_id = ${id};
        DELETE FROM sinistros WHERE contrato_id IN ${contratos};
        DELETE FROM beneficiarios WHERE contrato_id IN ${contratos};
        DELETE FROM cotacoes WHERE cliente_id = ${id};
        UPDATE cotacoes SET contrato_id = NULL WHERE contrato_id IN ${contratos};
        UPDATE contratos SET renovado_de = NULL WHERE renovado_de IN ${contratos};
        DELETE FROM contratos WHERE cliente_id = ${id};
        DELETE FROM clientes WHERE id = ${id};
      `)
    }
  })()
  return ids.length
}
