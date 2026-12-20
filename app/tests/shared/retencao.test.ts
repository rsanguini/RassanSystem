import { describe, expect, it } from 'vitest'
import {
  carimbo, carimboValido, idBackupValido, lerCarimboBanco, lerCarimboChaves, nomeArquivoBanco, nomeArquivoChaves,
  selecionarParaManter
} from '@/shared/retencao'

/** cópias diárias de `inicio` até `fim` (inclusive), uma por dia, nome = rassan-AAAA-MM-DD-1230.db */
function diarias(inicio: string, fim: string): { arquivo: string; criadaEm: string }[] {
  const r: { arquivo: string; criadaEm: string }[] = []
  const d = new Date(`${inicio}T00:00:00Z`)
  const f = new Date(`${fim}T00:00:00Z`)
  while (d <= f) {
    const iso = d.toISOString().slice(0, 10)
    r.push({ arquivo: `rassan-${iso}-1230.db`, criadaEm: `${iso}T12:30` })
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return r
}
const dia = (arquivo: string) => arquivo.slice(7, 17)
const ordenar = (xs: string[]) => [...xs].sort()

describe('selecionarParaManter', () => {
  it('20 cópias diárias: as 7 mais recentes e a mais antiga de cada semana (segunda a domingo)', () => {
    // 2026-12-20 é domingo; semanas: 30/11–06/12 (a partir de 01/12) e 07/12–13/12
    const r = selecionarParaManter(diarias('2026-12-01', '2026-12-20'), '2026-12-20')
    expect(ordenar(r.map(dia))).toEqual([
      '2026-12-01', '2026-12-07',
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'
    ])
  })

  it('muitos meses: 7 dias inteiros, uma por semana até 2 meses e a mais antiga de cada mês antes disso', () => {
    const copias = diarias('2026-05-10', '2026-12-20')
    const r = new Set(selecionarParaManter(copias, '2026-12-20').map(dia))
    // últimos 7 dias, todos
    for (const d of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) {
      expect(r.has(d)).toBe(true)
    }
    // de 20/10 (2 meses) a 13/12: uma por semana, a mais antiga de cada semana
    const semanais = [...r].filter((d) => d >= '2026-10-20' && d <= '2026-12-13').sort()
    expect(semanais).toEqual(['2026-10-20', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'])
    // antes de 20/10: a mais antiga de cada mês
    const mensais = [...r].filter((d) => d < '2026-10-20').sort()
    expect(mensais).toEqual(['2026-05-10', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01'])
    expect(r.size).toBe(7 + 8 + 6)
  })

  it('uma única cópia é mantida, mesmo muito antiga', () => {
    expect(selecionarParaManter([{ arquivo: 'a', criadaEm: '2020-01-01T12:30' }], '2026-12-20')).toEqual(['a'])
  })

  it('lista vazia devolve vazia', () => {
    expect(selecionarParaManter([], '2026-12-20')).toEqual([])
  })

  it('a mais recente sempre fica, mesmo caindo num mês que já tem cópia mais antiga', () => {
    const r = selecionarParaManter(
      [
        { arquivo: 'velha', criadaEm: '2026-01-02T12:30' },
        { arquivo: 'nova', criadaEm: '2026-01-20T12:30' }
      ],
      '2026-12-20'
    )
    expect(ordenar(r)).toEqual(['nova', 'velha'])
  })

  it('a ordem de entrada não muda o resultado', () => {
    const copias = diarias('2026-08-01', '2026-12-20')
    const embaralhadas = [...copias].reverse()
    embaralhadas.push(embaralhadas.splice(10, 1)[0])
    expect(ordenar(selecionarParaManter(embaralhadas, '2026-12-20'))).toEqual(
      ordenar(selecionarParaManter(copias, '2026-12-20'))
    )
  })

  it('limite de 7 dias: hoje−6 está nos 7 dias; hoje−7 já é semanal', () => {
    const r = selecionarParaManter(
      [
        { arquivo: 'd6', criadaEm: '2026-12-14T12:30' }, // segunda, hoje−6
        { arquivo: 'd7', criadaEm: '2026-12-13T12:30' }, // domingo, hoje−7 (semana 07–13)
        { arquivo: 'd8', criadaEm: '2026-12-12T12:30' }, // sábado, mesma semana, mais antiga
        { arquivo: 'hoje', criadaEm: '2026-12-20T12:30' }
      ],
      '2026-12-20'
    )
    expect(ordenar(r)).toEqual(['d6', 'd8', 'hoje'])
  })

  it('limite de 2 meses: exatamente 2 meses atrás é semanal; um dia antes é mensal', () => {
    const r = selecionarParaManter(
      [
        { arquivo: 'm1', criadaEm: '2026-10-01T12:30' }, // mensal (outubro)
        { arquivo: 'm2', criadaEm: '2026-10-19T12:30' }, // mensal, outubro já tem 01/10 → sai
        { arquivo: 's1', criadaEm: '2026-10-20T12:30' }, // exatamente 2 meses: semanal (semana 19–25/10)
        { arquivo: 's2', criadaEm: '2026-10-21T12:30' }, // mesma semana → sai
        { arquivo: 'hoje', criadaEm: '2026-12-20T12:30' }
      ],
      '2026-12-20'
    )
    expect(ordenar(r)).toEqual(['hoje', 'm1', 's1'])
  })

  it('2 meses antes de 31/12 vira 31/10; antes de 30/04 vira 28/02 (sem dia inexistente)', () => {
    expect(ordenar(selecionarParaManter(
      [{ arquivo: 'a', criadaEm: '2026-10-31T10:00' }, { arquivo: 'b', criadaEm: '2026-10-30T10:00' }, { arquivo: 'h', criadaEm: '2026-12-31T10:00' }],
      '2026-12-31'
    ))).toEqual(['a', 'b', 'h']) // 31/10 é semanal (semana 26/10–01/11), 30/10 é mensal (outubro)
    expect(ordenar(selecionarParaManter(
      [{ arquivo: 'a', criadaEm: '2026-02-28T10:00' }, { arquivo: 'b', criadaEm: '2026-02-27T10:00' }, { arquivo: 'h', criadaEm: '2026-04-30T10:00' }],
      '2026-04-30'
    ))).toEqual(['a', 'b', 'h'])
  })

  it('várias cópias no mesmo dia: todas ficam nos últimos 7 dias; na faixa semanal só a mais antiga', () => {
    const r = selecionarParaManter(
      [
        { arquivo: 'h1', criadaEm: '2026-12-20T09:00' },
        { arquivo: 'h2', criadaEm: '2026-12-20T12:30' },
        { arquivo: 'h3', criadaEm: '2026-12-20T18:05' },
        { arquivo: 's1', criadaEm: '2026-12-01T12:30' },
        { arquivo: 's2', criadaEm: '2026-12-01T18:00' }
      ],
      '2026-12-20'
    )
    expect(ordenar(r)).toEqual(['h1', 'h2', 'h3', 's1'])
  })

  it('cópia com data no futuro (relógio errado) ou data ilegível nunca é descartada', () => {
    const r = selecionarParaManter(
      [
        { arquivo: 'futuro', criadaEm: '2027-03-01T12:30' },
        { arquivo: 'estranha', criadaEm: 'xx' },
        { arquivo: 'velha1', criadaEm: '2025-01-01T12:30' },
        { arquivo: 'velha2', criadaEm: '2025-01-02T12:30' }
      ],
      '2026-12-20'
    )
    // a data futura não conta como "a mais recente": a mais recente de verdade (velha2) também fica
    expect(ordenar(r)).toEqual(['estranha', 'futuro', 'velha1', 'velha2'])
  })

  it('várias datas futuras: todas ficam e a mais recente real também', () => {
    const r = selecionarParaManter(
      [
        { arquivo: 'f1', criadaEm: '2027-03-01T12:30' },
        { arquivo: 'f2', criadaEm: '2027-04-01T12:30' },
        { arquivo: 'a', criadaEm: '2026-05-01T12:30' },
        { arquivo: 'b', criadaEm: '2026-05-03T12:30' }
      ],
      '2026-12-20'
    )
    expect(ordenar(r)).toEqual(['a', 'b', 'f1', 'f2'])
  })
})

describe('nomes e carimbos de backup', () => {
  it('carimbo a partir de AAAA-MM-DDTHH:MM', () => {
    expect(carimbo('2026-12-20T12:30')).toBe('2026-12-20-1230')
    expect(nomeArquivoBanco('2026-12-20-1230')).toBe('rassan-2026-12-20-1230.db')
    expect(nomeArquivoChaves('2026-12-20-1230')).toBe('chaves-2026-12-20-1230.json')
    expect(() => carimbo('2026-12-20')).toThrow()
    expect(() => carimbo('2026-02-30T12:30')).toThrow()
  })

  it('lê o carimbo só de nomes exatamente no padrão', () => {
    expect(lerCarimboBanco('rassan-2026-12-20-1230.db')).toBe('2026-12-20-1230')
    expect(lerCarimboChaves('chaves-2026-12-20-1230.json')).toBe('2026-12-20-1230')
    for (const n of ['rassan-2026-12-20-1230.db.tmp', 'rassan.db', 'x-rassan-2026-12-20-1230.db', 'rassan-2026-12-20-12300.db',
      'RASSAN-2026-12-20-1230.db', 'rassan-2026-13-20-1230.db', 'rassan-2026-12-20-2460.db', 'foto.pdf']) {
      expect(lerCarimboBanco(n)).toBeNull()
    }
    expect(lerCarimboChaves('chaves.json')).toBeNull()
  })

  it('carimboValido e idBackupValido recusam travessia e formatos estranhos', () => {
    expect(carimboValido('2026-12-20-1230')).toBe(true)
    for (const s of ['../2026-12-20-1230', '2026-12-20-1230/..', '2026-12-20-1230\\x', '', '2026-12-20', 42, null, '2026-02-30-1230']) {
      expect(carimboValido(s)).toBe(false)
    }
    expect(idBackupValido('local:2026-12-20-1230')).toEqual({ origem: 'local', carimbo: '2026-12-20-1230' })
    expect(idBackupValido('externo:2026-12-20-1230')).toEqual({ origem: 'externo', carimbo: '2026-12-20-1230' })
    expect(idBackupValido('antes:2026-12-20-1230')).toEqual({ origem: 'antes', carimbo: '2026-12-20-1230' })
    for (const s of ['outro:2026-12-20-1230', 'local:../../x', 'local:2026-12-20-1230/../a', 'C:\\Rassan\\x.db', 'local:', {}, undefined]) {
      expect(idBackupValido(s)).toBeNull()
    }
  })
})
