import { describe, it, expect } from 'vitest'
import {
  diasParaVencer, faixaVencimento, ordenarRenovacoes, filtrarRenovacoes,
  separarConcluidos, nomePastaSegura, nomeArquivoPdf, nomeUnico, somarUmAno, somarDias,
  proximoAniversario, textoDias, contemTexto
} from '@/shared/dominio'
import type { ItemRenovacao } from '@/shared/tipos'

const item = (o: Partial<ItemRenovacao>): ItemRenovacao => ({
  contratoId: 1, clienteId: 1, clienteNome: 'Ana', produto: 'automovel', seguradora: 'Porto',
  fim: '2027-01-09', situacao: 'sem_contato', ...o
})

describe('diasParaVencer', () => {
  it('conta dias', () => expect(diasParaVencer('2027-01-09', '2026-12-19')).toBe(21))
  it('vence hoje = 0', () => expect(diasParaVencer('2026-12-19', '2026-12-19')).toBe(0))
  it('ontem = -1', () => expect(diasParaVencer('2026-12-18', '2026-12-19')).toBe(-1))
  it('29/02 bissexto', () => {
    expect(diasParaVencer('2028-02-29', '2028-02-28')).toBe(1)
    expect(diasParaVencer('2028-03-01', '2028-02-28')).toBe(2)
  })
  it('vira o ano', () => expect(diasParaVencer('2027-01-01', '2026-12-31')).toBe(1))
  it('ano inteiro sem DST', () => expect(diasParaVencer('2027-12-31', '2026-12-31')).toBe(365))
})

describe('somarUmAno', () => {
  it('soma um ano mantendo dia e mês', () => {
    expect(somarUmAno('2026-12-31')).toBe('2027-12-31')
    expect(somarUmAno('2026-03-01')).toBe('2027-03-01')
  })
  it('29/02 vira 28/02 no ano seguinte (não 01/03)', () => {
    expect(somarUmAno('2028-02-29')).toBe('2029-02-28')
  })
  it('29/02 para ano bissexto de quatro anos depois não é afetado e 28/02 fica 28/02', () => {
    expect(somarUmAno('2027-02-28')).toBe('2028-02-28')
    expect(somarUmAno('2023-02-28')).toBe('2024-02-28')
  })
})

describe('faixaVencimento', () => {
  it.each([[-1, 'vencido'], [0, 'ate30'], [30, 'ate30'], [31, 'de31a60'], [60, 'de31a60'], [61, 'em_dia']] as const)(
    '%i -> %s', (d, f) => expect(faixaVencimento(d)).toBe(f))
})

describe('ordenarRenovacoes', () => {
  const hoje = '2026-12-19'
  it('urgência: sem contato antes de renovado, empate pelo vencimento', () => {
    const a = item({ contratoId: 1, situacao: 'renovado', fim: '2026-12-20' })
    const b = item({ contratoId: 2, situacao: 'sem_contato', fim: '2027-02-01' })
    const c = item({ contratoId: 3, situacao: 'sem_contato', fim: '2027-01-01' })
    const d = item({ contratoId: 4, situacao: 'em_negociacao', fim: '2026-12-25' })
    const e = item({ contratoId: 5, situacao: 'aguardando_cliente', fim: '2026-12-25' })
    const f = item({ contratoId: 6, situacao: 'nao_renovou', fim: '2026-12-01' })
    const r = ordenarRenovacoes([a, b, c, d, e, f], 'urgencia', hoje)
    expect(r.map(x => x.contratoId)).toEqual([3, 2, 5, 4, 1, 6])
  })
  it('vencimento: mais próximo (e vencido) primeiro, empate por nome', () => {
    const a = item({ contratoId: 1, fim: '2027-01-10', clienteNome: 'Zé' })
    const b = item({ contratoId: 2, fim: '2026-12-01', clienteNome: 'Bia' })
    const c = item({ contratoId: 3, fim: '2027-01-10', clienteNome: 'Ana' })
    expect(ordenarRenovacoes([a, b, c], 'vencimento', hoje).map(x => x.contratoId)).toEqual([2, 3, 1])
  })
  it('nome: ignora acento e caixa', () => {
    const a = item({ contratoId: 1, clienteNome: 'Zélia' })
    const b = item({ contratoId: 2, clienteNome: 'álvaro' })
    const c = item({ contratoId: 3, clienteNome: 'Bruno' })
    expect(ordenarRenovacoes([a, b, c], 'nome', hoje).map(x => x.contratoId)).toEqual([2, 3, 1])
  })
  it('não altera o array original', () => {
    const arr = [item({ contratoId: 1, fim: '2027-05-01' }), item({ contratoId: 2, fim: '2027-01-01' })]
    ordenarRenovacoes(arr, 'vencimento', hoje)
    expect(arr.map(x => x.contratoId)).toEqual([1, 2])
  })
  it('vencido sem resposta fica no topo da urgência', () => {
    const ok = item({ contratoId: 1, situacao: 'sem_contato', fim: '2026-12-20' })
    const venc = item({ contratoId: 2, situacao: 'sem_contato', fim: '2026-12-10' })
    expect(ordenarRenovacoes([ok, venc], 'urgencia', hoje)[0].contratoId).toBe(2)
  })
})

describe('filtrarRenovacoes / separarConcluidos', () => {
  const lista = [
    item({ contratoId: 1, situacao: 'sem_contato', produto: 'vida' }),
    item({ contratoId: 2, situacao: 'renovado', produto: 'vida' }),
    item({ contratoId: 3, situacao: 'nao_renovou', produto: 'celular' }),
    item({ contratoId: 4, situacao: 'em_negociacao', produto: 'celular' })
  ]
  it('sem filtro devolve tudo', () => expect(filtrarRenovacoes(lista, {})).toHaveLength(4))
  it('por situação', () => expect(filtrarRenovacoes(lista, { situacao: 'renovado' }).map(x => x.contratoId)).toEqual([2]))
  it('por produto e situação', () =>
    expect(filtrarRenovacoes(lista, { produto: 'celular', situacao: 'em_negociacao' }).map(x => x.contratoId)).toEqual([4]))
  it('separa concluídos (renovado e não renovou)', () => {
    const { ativos, concluidos } = separarConcluidos(lista)
    expect(ativos.map(x => x.contratoId)).toEqual([1, 4])
    expect(concluidos.map(x => x.contratoId)).toEqual([2, 3])
  })
})

describe('nomePastaSegura', () => {
  const reservado = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
  it('remove caracteres proibidos e ponto final', () => {
    const r = nomePastaSegura('João/Silva: CON.')
    expect(r).not.toMatch(/[\\/:*?"<>|]/)
    expect(r.endsWith('.')).toBe(false)
    expect(r).toContain('João')
  })
  it.each(['CON', 'nul', 'Com1', 'LPT9', 'aux.txt', 'PRN.'])('reservado %s', n => {
    const r = nomePastaSegura(n)
    expect(r).not.toMatch(reservado)
    expect(r.length).toBeGreaterThan(0)
  })
  it('limita a 80 caracteres', () => expect(nomePastaSegura('a'.repeat(200)).length).toBeLessThanOrEqual(80))
  it('vazio e só símbolos viram Sem nome', () => {
    expect(nomePastaSegura('')).toBe('Sem nome')
    expect(nomePastaSegura('  ...  ')).toBe('Sem nome')
    expect(nomePastaSegura('???')).toBe('Sem nome')
  })
  it('remove caracteres de controle e espaços finais', () => {
    expect(nomePastaSegura('Ana\u0000\u001f Maria  ')).toBe('Ana Maria')
  })
  it('mantém acentos', () => expect(nomePastaSegura('José Conceição')).toBe('José Conceição'))
  it('corte em 80 não deixa ponto/espaço final', () => {
    const r = nomePastaSegura('a'.repeat(79) + ' b')
    expect(r.endsWith(' ')).toBe(false)
  })
})

describe('nomeArquivoPdf', () => {
  it('exemplo do plano', () => expect(nomeArquivoPdf('2026-01-09', 'apolice', 'Porto Seguro')).toBe('2026-01-09_Apolice_PortoSeguro.pdf'))
  it('acentos e símbolos', () => {
    expect(nomeArquivoPdf('2026-03-02', 'cotacao', 'Tókio Marine/S.A.')).toBe('2026-03-02_Cotacao_TokioMarineSA.pdf')
  })
  it('seguradora vazia não deixa sublinhado duplo', () => {
    expect(nomeArquivoPdf('2026-03-02', 'boleto', '')).toBe('2026-03-02_Boleto_SemSeguradora.pdf')
  })
})

describe('nomeUnico', () => {
  it('livre fica igual', () => expect(nomeUnico('a.pdf', [])).toBe('a.pdf'))
  it('(2)', () => expect(nomeUnico('a.pdf', ['a.pdf'])).toBe('a (2).pdf'))
  it('(3)', () => expect(nomeUnico('a.pdf', ['a.pdf', 'a (2).pdf'])).toBe('a (3).pdf'))
  it('ignora caixa (Windows)', () => expect(nomeUnico('A.PDF', ['a.pdf'])).toBe('A (2).PDF'))
  it('sem extensão', () => expect(nomeUnico('nota', ['nota'])).toBe('nota (2)'))
  it('só a última extensão', () => expect(nomeUnico('a.b.pdf', ['a.b.pdf'])).toBe('a.b (2).pdf'))
})

describe('somarDias', () => {
  it('soma dias só com texto, cruzando mês, ano e fevereiro bissexto', () => {
    expect(somarDias('2026-12-20', 3)).toBe('2026-12-23')
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02')
    expect(somarDias('2026-01-30', 3)).toBe('2026-02-02')
    expect(somarDias('2027-02-27', 3)).toBe('2027-03-02')
    expect(somarDias('2028-02-27', 3)).toBe('2028-03-01') // 2028 é bissexto (29/02 existe)
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29')
    expect(somarDias('2100-02-28', 1)).toBe('2100-03-01') // 2100 não é bissexto
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
    expect(somarDias('2026-12-20', 0)).toBe('2026-12-20')
  })
})

describe('proximoAniversario', () => {
  it('mesmo dia ainda conta (hoje é o aniversário)', () => {
    expect(proximoAniversario('2024-03-15', '2026-03-15')).toBe('2026-03-15')
  })
  it('já passou neste ano: vai para o ano seguinte', () => {
    expect(proximoAniversario('2024-03-15', '2026-03-16')).toBe('2027-03-15')
  })
  it('vira o ano: de dezembro para janeiro', () => {
    expect(proximoAniversario('2020-01-10', '2026-12-20')).toBe('2027-01-10')
  })
  it('29/02: cai em 28/02 nos anos que não são bissextos e volta a 29/02 no bissexto', () => {
    expect(proximoAniversario('2024-02-29', '2026-01-10')).toBe('2026-02-28')
    expect(proximoAniversario('2024-02-29', '2027-03-01')).toBe('2028-02-29')
    expect(proximoAniversario('2024-02-29', '2028-02-29')).toBe('2028-02-29')
    expect(proximoAniversario('2024-02-29', '2028-03-01')).toBe('2029-02-28')
  })
  it('nunca devolve data antes da data base', () => {
    expect(proximoAniversario('2030-05-01', '2026-01-01')).toBe('2030-05-01')
  })
})

describe('textoDias e contemTexto', () => {
  it('textoDias descreve vencido, hoje e futuro', () => {
    expect(textoDias('2026-12-19', '2026-12-20')).toBe('vencido há 1 dia')
    expect(textoDias('2026-12-10', '2026-12-20')).toBe('vencido há 10 dias')
    expect(textoDias('2026-12-20', '2026-12-20')).toBe('vence hoje')
    expect(textoDias('2026-12-21', '2026-12-20')).toBe('em 1 dia')
    expect(textoDias('2027-01-20', '2026-12-20')).toBe('em 31 dias')
  })
  it('contemTexto ignora acento, caixa e espaços repetidos; consulta vazia casa tudo', () => {
    expect(contemTexto('José  da Conceição', 'jose da conc')).toBe(true)
    expect(contemTexto('JOÃO', 'joao')).toBe(true)
    expect(contemTexto('Ana', 'bia')).toBe(false)
    expect(contemTexto(null, 'a')).toBe(false)
    expect(contemTexto('Ana', '  ')).toBe(true)
    expect(contemTexto(null, '')).toBe(true)
  })
})

describe('filtrarRenovacoes: sem_resposta', () => {
  it('sem_resposta = sem contato + aguardando cliente', () => {
    const itens = [
      item({ contratoId: 1, situacao: 'sem_contato' }), item({ contratoId: 2, situacao: 'aguardando_cliente' }),
      item({ contratoId: 3, situacao: 'em_negociacao' }), item({ contratoId: 4, situacao: 'renovado' })
    ]
    expect(filtrarRenovacoes(itens, { situacao: 'sem_resposta' }).map((i) => i.contratoId)).toEqual([1, 2])
  })
})
