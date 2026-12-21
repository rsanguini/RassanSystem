// @vitest-environment node
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBanco, migrar, type Db } from '@/main/banco'
import { montarRelatorioMensal, ValidacaoRelatorio } from '@/main/relatorio'
import { adicionarBeneficiario, darSaidaBeneficiario, listarBeneficiarios } from '@/main/repos/beneficiarios'
import { criarCliente } from '@/main/repos/clientes'
import { cancelarContrato, criarContrato, reativarContrato } from '@/main/repos/contratos'
import { alterarRetorno, criarCotacao, fecharCotacao, mudarEtapa } from '@/main/repos/cotacoes'
import { inserirDocumento } from '@/main/repos/documentos'
import { moverParaLixeira } from '@/main/repos/lixeira'
import { renovar } from '@/main/repos/renovacoes'
import { abrirSinistro, mudarSituacaoSinistro } from '@/main/repos/sinistros'
import { registrarCancelamento, registrarRenovacao } from '@/main/registro'
import type { BlocoRelatorio, RelatorioMensal } from '@/shared/relatorio'
import { mesValido, nomeMes, somarMes, ultimoDiaDoMes } from '@/shared/relatorio'
import type { NovoContrato, Produto } from '@/shared/tipos'

let pasta: string
let db: Db
const HOJE = '2026-12-21'

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'rassan-relatorio-'))
  db = abrirBanco(join(pasta, 'rassan.db'), randomBytes(32), { criar: true })
  migrar(db)
})
afterEach(() => {
  db.close()
  rmSync(pasta, { recursive: true, force: true })
})

const cliente = (nome: string, o: { documento?: string; telefone?: string; email?: string; tipo?: 'pessoa' | 'empresa' } = {}) =>
  criarCliente(db, { tipo: o.tipo ?? 'pessoa', nome, telefone: o.telefone ?? '(11) 98888-7777', ...(o.email ? { email: o.email } : {}), ...(o.documento ? { documento: o.documento } : {}) }, '2026-01-01').id

function contrato(clienteId: number, produto: Produto, criadoEm: string, o: Partial<NovoContrato> = {}) {
  return criarContrato(db, { clienteId, produto, seguradora: 'Porto', inicio: '2026-01-10', fim: '2027-01-10', premio: 1500, ...o }, criadoEm)
}
const relatorio = (mes = '2026-12', hoje = HOJE): RelatorioMensal => montarRelatorioMensal(db, mes, hoje)
const blocoDe = (r: RelatorioMensal, nome: string) => r.blocos.filter((b) => b.clienteNome === nome)
const textos = (b: BlocoRelatorio) => b.eventos.map((e) => `${e.data} ${e.tipo}`)
const doc = (clienteId: number, o: { contratoId?: number | null; cotacaoId?: number | null; sinistroId?: number | null; criadoEm: string; nome: string }) =>
  inserirDocumento(db, {
    clienteId, contratoId: o.contratoId ?? null, cotacaoId: o.cotacaoId ?? null, sinistroId: o.sinistroId ?? null, tipo: 'apolice',
    caminhoRelativo: `Pasta/${o.nome}`, nomeOriginal: o.nome, data: o.criadoEm, seguradora: 'Porto', criadoEm: o.criadoEm
  })

describe('mês: contas de calendário', () => {
  it('valida AAAA-MM', () => {
    expect(['2026-12', '2026-01'].every(mesValido)).toBe(true)
    expect(['2026-13', '2026-00', '26-12', '2026-1', '', null, 202612].some(mesValido)).toBe(false)
  })
  it('último dia do mês, inclusive fevereiro bissexto', () => {
    expect(ultimoDiaDoMes('2028-02')).toBe('2028-02-29')
    expect(ultimoDiaDoMes('2027-02')).toBe('2027-02-28')
    expect(ultimoDiaDoMes('2100-02')).toBe('2100-02-28') // século não bissexto
    expect(ultimoDiaDoMes('2026-12')).toBe('2026-12-31')
    expect(ultimoDiaDoMes('2026-04')).toBe('2026-04-30')
  })
  it('soma de meses cruza o ano nos dois sentidos', () => {
    expect(somarMes('2026-12', 1)).toBe('2027-01')
    expect(somarMes('2027-01', -1)).toBe('2026-12')
    expect(nomeMes('2027-01')).toBe('janeiro de 2027')
  })
})

describe('período', () => {
  it('mês corrente é parcial e vai até hoje', () => {
    const r = relatorio('2026-12', '2026-12-21')
    expect(r.periodo).toEqual({ inicio: '2026-12-01', fim: '2026-12-21', parcial: true })
    expect(r.nomeMes).toBe('dezembro de 2026')
  })
  it('mês já terminado é completo; no último dia do mês também', () => {
    expect(relatorio('2026-11', '2026-12-21').periodo).toEqual({ inicio: '2026-11-01', fim: '2026-11-30', parcial: false })
    expect(relatorio('2026-12', '2026-12-31').periodo).toEqual({ inicio: '2026-12-01', fim: '2026-12-31', parcial: false })
  })
  it('fevereiro bissexto e não bissexto', () => {
    expect(relatorio('2028-02', '2028-03-05').periodo.fim).toBe('2028-02-29')
    expect(relatorio('2027-02', '2027-03-05').periodo.fim).toBe('2027-02-28')
  })
  it('mês que ainda não começou, mês ou data inválidos são recusados', () => {
    expect(() => relatorio('2027-01', '2026-12-31')).toThrow(ValidacaoRelatorio)
    expect(() => relatorio('2026-13')).toThrow('Mês inválido')
    expect(() => relatorio('dezembro')).toThrow(ValidacaoRelatorio)
    expect(() => relatorio('2026-12', '2026-02-30')).toThrow('Data de hoje inválida')
  })
  it('mês vazio: sem blocos, totais zerados e vazio = true', () => {
    const r = relatorio()
    expect(r.vazio).toBe(true)
    expect(r.blocos).toEqual([])
    expect(r.totais).toEqual({
      cotacoesAbertas: 0, cotacoesFechadas: 0, cotacoesPerdidas: 0, contratosNovos: 0, renovacoes: 0, renovacoesEmAndamento: 0,
      naoRenovou: 0, cancelamentos: 0, pedidosCancelamento: 0, sinistrosAbertos: 0, sinistrosEncerrados: 0, pdfsAnexados: 0,
      saude: { entradas: 0, saidas: 0, vidasAtivas: 0 }
    })
  })
})

describe('virada de ano e limites do mês', () => {
  it('31/12 entra em dezembro e 01/01 em janeiro; cada relatório vê só o seu mês', () => {
    const c = cliente('Ana')
    contrato(c, 'automovel', '2026-12-31', { camposProduto: { placa: 'ABC1D23' } })
    contrato(c, 'residencial', '2027-01-01')
    const dez = montarRelatorioMensal(db, '2026-12', '2027-01-10')
    const jan = montarRelatorioMensal(db, '2027-01', '2027-01-10')
    expect(dez.blocos.map((b) => b.produto)).toEqual(['automovel'])
    expect(dez.blocos[0].eventos[0].data).toBe('2026-12-31')
    expect(jan.blocos.map((b) => b.produto)).toEqual(['residencial'])
    expect(jan.periodo).toEqual({ inicio: '2027-01-01', fim: '2027-01-10', parcial: true })
  })
  it('primeiro e último dia do mês contam; o dia anterior e o seguinte não', () => {
    const c = cliente('Ana')
    contrato(c, 'automovel', '2026-11-30')
    contrato(c, 'celular', '2026-12-01')
    contrato(c, 'viagem', '2026-12-31')
    const r = montarRelatorioMensal(db, '2026-12', '2027-02-01')
    expect(r.blocos.map((b) => b.produto).sort()).toEqual(['celular', 'viagem'])
  })
  it('fevereiro bissexto: 29/02 entra em fevereiro de 2028', () => {
    const c = cliente('Ana')
    contrato(c, 'automovel', '2028-02-29')
    contrato(c, 'celular', '2028-03-01')
    expect(montarRelatorioMensal(db, '2028-02', '2028-03-10').blocos.map((b) => b.produto)).toEqual(['automovel'])
    expect(montarRelatorioMensal(db, '2028-03', '2028-03-10').blocos.map((b) => b.produto)).toEqual(['celular'])
  })
})

describe('mês parcial: corte em hoje', () => {
  it('o que tem data depois de hoje não entra (cancelamento e entrada de vida futuros)', () => {
    const c = cliente('Padaria', { tipo: 'empresa' })
    const k = contrato(c, 'convenios_saude', '2026-01-02', { camposProduto: { operadora: 'Amil', aniversario: '2026-03-01' } }).id
    adicionarBeneficiario(db, k, { nome: 'Ana', parentesco: 'titular', entrada: '2026-12-20' }, '2026-12-20')
    adicionarBeneficiario(db, k, { nome: 'Bia', parentesco: 'titular', entrada: '2026-12-25' }, '2026-12-20')
    const d = contrato(c, 'automovel', '2026-01-02')
    cancelarContrato(db, d.id, '2026-12-28', 'Vendeu o carro')
    const r = relatorio('2026-12', '2026-12-21')
    const saude = r.blocos.find((b) => b.produto === 'convenios_saude')!
    expect(saude.eventos.map((e) => e.texto)).toEqual(['Entrada de Ana (titular)'])
    expect(r.blocos.find((b) => b.produto === 'automovel')).toBeUndefined()
    expect(r.totais.cancelamentos).toBe(0)
    expect(r.totais.saude).toEqual({ entradas: 1, saidas: 0, vidasAtivas: 1 })
    // no dia seguinte ao fim do mês o relatório completo mostra tudo
    const cheio = relatorio('2026-12', '2027-01-05')
    expect(cheio.totais.cancelamentos).toBe(1)
    expect(cheio.totais.saude.entradas).toBe(2)
  })
})

describe('um bloco por cliente + seguro', () => {
  it('cliente com dois produtos aparece duas vezes, em sequência; antes e depois vêm outros clientes', () => {
    const joao = cliente('João Souza', { documento: '52998224725' })
    const ana = cliente('Ana Lima')
    const zeca = cliente('Zeca')
    contrato(zeca, 'automovel', '2026-12-02')
    contrato(joao, 'residencial', '2026-12-03', { camposProduto: { endereco: 'Rua A, 10' } })
    contrato(joao, 'automovel', '2026-12-04', { camposProduto: { placa: 'ABC1D23', modelo: 'Onix' } })
    contrato(ana, 'celular', '2026-12-05')
    const r = relatorio()
    expect(r.blocos.map((b) => `${b.clienteNome}|${b.produtoRotulo}`)).toEqual([
      'Ana Lima|Celular', 'João Souza|Automóvel', 'João Souza|Residencial', 'Zeca|Automóvel'
    ])
    const carro = r.blocos[1]
    expect(carro.documento).toBe('529.982.247-25')
    expect(carro.detalhe).toContain('Placa ABC-1D23')
    expect(carro.detalhe).toContain('Modelo Onix')
    expect(carro.contato).toBe('+55 (11) 98888-7777')
    expect(carro.seguradora).toBe('Porto')
    expect(carro.vigencia).toEqual({ inicio: '2026-01-10', fim: '2027-01-10' })
    expect(carro.premio).toBe(1500)
  })
  it('dois seguros do mesmo produto (dois carros) ficam juntos, na ordem de cadastro', () => {
    const c = cliente('João')
    contrato(c, 'automovel', '2026-12-03', { camposProduto: { placa: 'AAA1A11' } })
    contrato(c, 'automovel', '2026-12-04', { camposProduto: { placa: 'BBB2B22' } })
    const r = relatorio()
    expect(r.blocos.map((b) => b.detalhe)).toEqual([expect.stringContaining('AAA-1A11'), expect.stringContaining('BBB-2B22')])
  })
  it('ordena por nome sem acento nem caixa (Álvaro antes de Ana; Érica entre Diego e Fábio)', () => {
    for (const n of ['Fábio', 'ana', 'Érica', 'Álvaro', 'Diego', 'zélia']) contrato(cliente(n), 'celular', '2026-12-02')
    expect(relatorio().blocos.map((b) => b.clienteNome)).toEqual(['Álvaro', 'ana', 'Diego', 'Érica', 'Fábio', 'zélia'])
  })
  it('cliente na Lixeira some de tudo (blocos e totais)', () => {
    const c = cliente('Fantasma')
    const k = contrato(c, 'automovel', '2026-12-02')
    abrirSinistro(db, { contratoId: k.id, data: '2026-12-03', tipo: 'Colisão' }, '2026-12-03')
    criarCotacao(db, { clienteId: c, produto: 'residencial', origem: 'whatsapp' }, '2026-12-04')
    doc(c, { contratoId: k.id, criadoEm: '2026-12-05', nome: 'a.pdf' })
    moverParaLixeira(db, c, '2026-12-06')
    const r = relatorio()
    expect(r.blocos).toEqual([])
    expect(r.vazio).toBe(true)
    expect(r.totais.contratosNovos + r.totais.sinistrosAbertos + r.totais.cotacoesAbertas + r.totais.pdfsAnexados).toBe(0)
  })
})

describe('cotações', () => {
  it('cotação sem contrato (aberta) vira bloco próprio por cliente + produto, com retorno previsto', () => {
    const c = cliente('Ana')
    const q = criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'instagram' }, '2026-12-10')
    alterarRetorno(db, q.id, '2026-12-28')
    const r = relatorio()
    expect(r.blocos).toHaveLength(1)
    const b = r.blocos[0]
    expect(b.tipo).toBe('cotacao')
    expect(b.produtoRotulo).toBe('Automóvel')
    expect(b.vigencia).toBeNull()
    expect(b.situacao).toContain('em aberto')
    expect(b.situacao).toContain('28/12/2026')
    expect(textos(b)).toEqual(['2026-12-10 cotacao_criada'])
    expect(b.eventos[0].texto).toContain('Instagram')
    expect(r.totais.cotacoesAbertas).toBe(1)
  })
  it('duas cotações do mesmo cliente e produto ficam num bloco; produtos diferentes, em blocos diferentes', () => {
    const c = cliente('Ana')
    criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'whatsapp' }, '2026-12-02')
    criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'whatsapp' }, '2026-12-09')
    criarCotacao(db, { clienteId: c, produto: 'vida', origem: 'whatsapp' }, '2026-12-09')
    const r = relatorio()
    expect(r.blocos.map((b) => [b.produtoRotulo, b.eventos.length])).toEqual([['Automóvel', 2], ['Vida', 1]])
    expect(r.totais.cotacoesAbertas).toBe(3)
  })
  it('perdida: evento datado pelo histórico, com motivo; some do "em aberto"', () => {
    const c = cliente('Ana')
    const q = criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'whatsapp' }, '2026-12-02')
    mudarEtapa(db, q.id, 'perdida', 'Achou mais barato', '2026-12-15')
    const b = relatorio().blocos[0]
    expect(textos(b)).toEqual(['2026-12-02 cotacao_criada', '2026-12-15 cotacao_perdida'])
    expect(b.eventos[1].texto).toContain('Achou mais barato')
    expect(b.situacao).toContain('perdida')
    expect(relatorio().totais).toMatchObject({ cotacoesAbertas: 1, cotacoesPerdidas: 1 })
    // no relatório de antes da perda, a cotação ainda estava em aberto
    const antes = relatorio('2026-12', '2026-12-10').blocos[0]
    expect(antes.situacao).toContain('em aberto')
  })
  it('perdida em outro mês que a criação: cada mês mostra o que aconteceu nele', () => {
    const c = cliente('Ana')
    const q = criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'whatsapp' }, '2026-11-20')
    mudarEtapa(db, q.id, 'perdida', 'Desistiu', '2026-12-03')
    expect(textos(montarRelatorioMensal(db, '2026-11', HOJE).blocos[0])).toEqual(['2026-11-20 cotacao_criada'])
    expect(textos(relatorio().blocos[0])).toEqual(['2026-12-03 cotacao_perdida'])
    expect(relatorio().totais).toMatchObject({ cotacoesAbertas: 0, cotacoesPerdidas: 1 })
  })
  it('perdida antiga sem registro de data (dados anteriores): usa a data da cotação e diz isso na documentação', () => {
    const c = cliente('Ana')
    db.prepare(`INSERT INTO cotacoes (cliente_id, produto, origem, etapa, motivo_perda, criado_em) VALUES (?, 'automovel', 'whatsapp', 'perdida', 'Sem resposta', '2026-12-04')`).run(c)
    const b = relatorio().blocos[0]
    expect(textos(b)).toEqual(['2026-12-04 cotacao_criada', '2026-12-04 cotacao_perdida'])
  })
  it('fechada: entra no bloco do contrato (nada de bloco de cotação à parte), com um único evento de fechamento', () => {
    const c = cliente('Ana')
    const q = criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'whatsapp' }, '2026-12-02')
    fecharCotacao(db, q.id, { clienteId: c, produto: 'automovel', seguradora: 'Azul', fim: '2027-12-10', inicio: '2026-12-10', premio: 2300 }, '2026-12-10')
    const r = relatorio()
    expect(r.blocos).toHaveLength(1)
    const b = r.blocos[0]
    expect(b.tipo).toBe('seguro')
    expect(b.seguradora).toBe('Azul')
    expect(textos(b)).toEqual(['2026-12-02 cotacao_criada', '2026-12-10 cotacao_fechada'])
    expect(b.eventos[1].texto).toContain('Azul')
    expect(r.totais).toMatchObject({ cotacoesAbertas: 1, cotacoesFechadas: 1, contratosNovos: 1 })
  })
})

describe('contrato novo, renovação, cancelamento', () => {
  it('contrato cadastrado direto: evento "contrato novo"', () => {
    const c = cliente('Ana')
    contrato(c, 'automovel', '2026-12-08')
    const b = relatorio().blocos[0]
    expect(textos(b)).toEqual(['2026-12-08 contrato_novo'])
    expect(b.situacao).toBe('Ativo')
  })
  it('renovação concluída: um único bloco para a linha do seguro; mostra a vigência nova; não conta como contrato novo', () => {
    const c = cliente('Ana')
    const velho = contrato(c, 'automovel', '2025-12-15', { inicio: '2025-12-15', fim: '2026-12-15', camposProduto: { placa: 'ABC1D23' } })
    renovar(db, velho.id, { inicio: '2026-12-15', fim: '2027-12-15', premio: 1800 }, '2026-12-12')
    const r = relatorio()
    expect(r.blocos).toHaveLength(1)
    const b = r.blocos[0]
    expect(textos(b)).toEqual(['2026-12-12 renovacao_concluida'])
    expect(b.vigencia).toEqual({ inicio: '2026-12-15', fim: '2027-12-15' })
    expect(b.premio).toBe(1800)
    expect(b.detalhe).toContain('ABC-1D23')
    expect(r.totais).toMatchObject({ renovacoes: 1, contratosNovos: 0 })
  })
  it('em mês anterior à renovação, o bloco mostra a vigência que valia naquele mês', () => {
    const c = cliente('Ana')
    const velho = contrato(c, 'automovel', '2025-12-15', { inicio: '2025-12-15', fim: '2026-12-15' })
    renovar(db, velho.id, { inicio: '2026-12-15', fim: '2027-12-15' }, '2026-12-12')
    abrirSinistro(db, { contratoId: velho.id, data: '2026-11-02', tipo: 'Colisão' }, '2026-11-03')
    const nov = montarRelatorioMensal(db, '2026-11', HOJE).blocos[0]
    expect(nov.vigencia).toEqual({ inicio: '2025-12-15', fim: '2026-12-15' })
  })
  it('renovação em andamento (registro rápido) e "não renovou"', async () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05', { fim: '2026-12-30' })
    const k2 = contrato(c, 'celular', '2026-01-05', { fim: '2026-12-30' })
    await registrarRenovacao(db, pasta, { como: 'andamento', contratoId: k.id, situacao: 'aguardando_cliente', nota: 'Vai ver com a esposa' }, '2026-12-14')
    db.prepare(`UPDATE contratos SET situacao_renovacao='nao_renovou' WHERE id=?`).run(k2.id)
    db.prepare(`INSERT INTO historico (entidade, entidade_id, evento, detalhe, em) VALUES ('contrato', ?, 'nao_renovou', NULL, '2026-12-16')`).run(k2.id)
    const r = relatorio()
    const carro = r.blocos.find((b) => b.produto === 'automovel')!
    expect(carro.eventos[0].tipo).toBe('renovacao_andamento')
    expect(carro.eventos[0].texto).toContain('Aguardando cliente')
    expect(carro.eventos[0].texto).toContain('Vai ver com a esposa')
    expect(r.blocos.find((b) => b.produto === 'celular')!.eventos.map((e) => e.tipo)).toEqual(['nao_renovou'])
    expect(r.totais).toMatchObject({ renovacoesEmAndamento: 1, naoRenovou: 1 })
  })
  it('cancelamento: pedido, desistência, confirmação e reativação, em ordem cronológica', () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05')
    registrarCancelamento(db, { como: 'pedido', contratoId: k.id, data: '2026-12-03', motivo: 'Vendeu o carro' }, '2026-12-03')
    cancelarContrato(db, k.id, '2026-12-18', 'Vendeu o carro')
    const r = relatorio()
    const b = r.blocos[0]
    expect(textos(b)).toEqual(['2026-12-03 cancelamento_solicitado', '2026-12-18 cancelamento_confirmado'])
    expect(b.eventos[1].texto).toContain('Vendeu o carro')
    expect(b.situacao).toContain('Cancelado em 18/12/2026')
    expect(r.totais).toMatchObject({ pedidosCancelamento: 1, cancelamentos: 1 })
    reativarContrato(db, k.id, '2026-12-19')
    expect(textos(relatorio().blocos[0])).toEqual(['2026-12-03 cancelamento_solicitado', '2026-12-18 cancelamento_confirmado', '2026-12-19 contrato_reativado'])
  })
  it('cancelamento só com a data do contrato (sem histórico): usa cancelado_em', () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05')
    db.prepare(`UPDATE contratos SET situacao='cancelado', cancelado_em='2026-12-09', motivo_cancelamento='Mudou de cidade' WHERE id=?`).run(k.id)
    const b = relatorio().blocos[0]
    expect(textos(b)).toEqual(['2026-12-09 cancelamento_confirmado'])
    expect(b.eventos[0].texto).toContain('Mudou de cidade')
  })
  it('pedido em andamento mostra a situação do fim do período (cancelado depois do período ainda era ativo)', () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05')
    registrarCancelamento(db, { como: 'pedido', contratoId: k.id, data: '2026-12-03', motivo: 'x' }, '2026-12-03')
    cancelarContrato(db, k.id, '2027-01-10', 'x')
    const dez = montarRelatorioMensal(db, '2026-12', '2027-02-01').blocos[0]
    expect(dez.situacao).not.toContain('Cancelado em')
    expect(dez.situacao).toContain('Cancelamento solicitado')
  })
})

describe('sinistros', () => {
  it('aberto, mudou de situação e encerrado, na ordem; totais de abertos e encerrados', () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05')
    const s = abrirSinistro(db, { contratoId: k.id, data: '2026-12-01', tipo: 'Colisão' }, '2026-12-03')
    mudarSituacaoSinistro(db, s.id, 'em_analise', '2026-12-10')
    mudarSituacaoSinistro(db, s.id, 'pago', '2026-12-15')
    const r = relatorio()
    const b = r.blocos[0]
    expect(textos(b)).toEqual(['2026-12-03 sinistro_aberto', '2026-12-10 sinistro_situacao', '2026-12-15 sinistro_encerrado'])
    expect(b.eventos[0].texto).toContain('Colisão')
    expect(b.eventos[0].texto).toContain('01/12/2026') // data da ocorrência
    expect(b.eventos[1].texto).toContain('Aberto → Em análise')
    expect(b.eventos[2].texto).toContain('Pago')
    expect(r.totais).toMatchObject({ sinistrosAbertos: 1, sinistrosEncerrados: 1 })
  })
  it('sinistro aberto em um mês e encerrado no seguinte: um evento em cada mês', () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05')
    const s = abrirSinistro(db, { contratoId: k.id, data: '2026-11-25', tipo: 'Roubo' }, '2026-11-26')
    mudarSituacaoSinistro(db, s.id, 'encerrado', '2026-12-04')
    expect(montarRelatorioMensal(db, '2026-11', HOJE).totais).toMatchObject({ sinistrosAbertos: 1, sinistrosEncerrados: 0 })
    expect(relatorio().totais).toMatchObject({ sinistrosAbertos: 0, sinistrosEncerrados: 1 })
  })
  it('sinistro de contrato cancelado continua aparecendo', () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05')
    abrirSinistro(db, { contratoId: k.id, data: '2026-12-01', tipo: 'Colisão' }, '2026-12-03')
    cancelarContrato(db, k.id, '2026-12-05', 'x')
    expect(textos(relatorio().blocos[0])).toEqual(['2026-12-03 sinistro_aberto', '2026-12-05 cancelamento_confirmado'])
  })
})

describe('PDFs anexados', () => {
  it('PDF do contrato, de sinistro e de cotação vão para o bloco certo, com o nome do arquivo', () => {
    const c = cliente('Ana')
    const k = contrato(c, 'automovel', '2026-01-05')
    const s = abrirSinistro(db, { contratoId: k.id, data: '2026-12-01', tipo: 'Colisão' }, '2026-12-03')
    const q = criarCotacao(db, { clienteId: c, produto: 'vida', origem: 'whatsapp' }, '2026-12-02')
    doc(c, { contratoId: k.id, criadoEm: '2026-12-06', nome: '2026-12-06_apolice_Porto.pdf' })
    doc(c, { sinistroId: s.id, criadoEm: '2026-12-07', nome: 'bo.pdf' })
    doc(c, { cotacaoId: q.id, criadoEm: '2026-12-08', nome: 'cotacao_vida.pdf' })
    const r = relatorio()
    const carro = r.blocos.find((b) => b.produto === 'automovel')!
    expect(carro.eventos.filter((e) => e.tipo === 'pdf').map((e) => e.texto)).toEqual([
      expect.stringContaining('2026-12-06_apolice_Porto.pdf'), expect.stringContaining('bo.pdf')
    ])
    const vida = r.blocos.find((b) => b.produto === 'vida')!
    expect(vida.tipo).toBe('cotacao')
    expect(vida.eventos.at(-1)!.texto).toContain('cotacao_vida.pdf')
    expect(r.totais.pdfsAnexados).toBe(3)
  })
  it('PDF sem seguro nem cotação fica num bloco do cliente; PDF de outro mês não conta', () => {
    const c = cliente('Ana')
    doc(c, { criadoEm: '2026-12-06', nome: 'rg.pdf' })
    doc(c, { criadoEm: '2026-11-30', nome: 'velho.pdf' })
    const r = relatorio()
    expect(r.blocos).toHaveLength(1)
    expect(r.blocos[0]).toMatchObject({ tipo: 'cliente', produto: null, produtoRotulo: 'Sem seguro específico' })
    expect(r.blocos[0].eventos).toHaveLength(1)
    expect(r.totais.pdfsAnexados).toBe(1)
  })
  it('cotação fechada: o PDF que foi da cotação aparece no bloco do contrato', () => {
    const c = cliente('Ana')
    const q = criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'whatsapp' }, '2026-12-02')
    doc(c, { cotacaoId: q.id, criadoEm: '2026-12-02', nome: 'cot.pdf' })
    fecharCotacao(db, q.id, { clienteId: c, produto: 'automovel', seguradora: 'Azul', fim: '2027-12-10' }, '2026-12-10')
    const r = relatorio()
    expect(r.blocos).toHaveLength(1)
    expect(textos(r.blocos[0])).toEqual(['2026-12-02 cotacao_criada', '2026-12-02 pdf', '2026-12-10 cotacao_fechada'])
  })
})

describe('planos de saúde: movimento', () => {
  it('entradas e saídas do mês por vida, com data; totais e vidas ativas no fim do período', () => {
    const c = cliente('Padaria', { tipo: 'empresa' })
    const k = contrato(c, 'convenios_saude', '2026-01-02', { camposProduto: { operadora: 'Amil', tipo_plano: 'empresarial', aniversario: '2026-03-01' } })
    adicionarBeneficiario(db, k.id, { nome: 'Ana', parentesco: 'titular', entrada: '2026-01-02' }, '2026-01-02')
    adicionarBeneficiario(db, k.id, { nome: 'Caio', parentesco: 'dependente', entrada: '2026-01-02' }, '2026-01-02')
    adicionarBeneficiario(db, k.id, { nome: 'Bia', parentesco: 'dependente', entrada: '2026-12-09' }, '2026-12-09')
    adicionarBeneficiario(db, k.id, { nome: 'Davi', parentesco: 'titular', entrada: '2026-11-30' }, '2026-11-30')
    darSaidaBeneficiario(db, listarBeneficiarios(db, k.id).find((b) => b.nome === 'Caio')!.id, '2026-12-15')
    const r = relatorio()
    const b = r.blocos[0]
    expect(b.produtoRotulo).toContain('saúde')
    expect(b.detalhe).toContain('Amil')
    expect(b.eventos.filter((e) => e.tipo.startsWith('saude')).map((e) => `${e.data} ${e.texto}`)).toEqual([
      '2026-12-09 Entrada de Bia (dependente)', '2026-12-15 Saída de Caio (dependente)'
    ])
    expect(r.totais.saude).toEqual({ entradas: 1, saidas: 1, vidasAtivas: 3 })
  })
  it('vidas movidas pela renovação continuam no mesmo bloco', () => {
    const c = cliente('Padaria', { tipo: 'empresa' })
    const k = contrato(c, 'convenios_saude', '2025-12-20', { inicio: '2025-12-20', fim: '2026-12-20', camposProduto: { operadora: 'Amil', aniversario: '2025-12-20' } })
    adicionarBeneficiario(db, k.id, { nome: 'Ana', parentesco: 'titular', entrada: '2025-12-20' }, '2025-12-20')
    const novo = renovar(db, k.id, { inicio: '2026-12-20', fim: '2027-12-20' }, '2026-12-18')
    adicionarBeneficiario(db, novo.id, { nome: 'Bia', parentesco: 'titular', entrada: '2026-12-19' }, '2026-12-19')
    const r = relatorio()
    expect(r.blocos).toHaveLength(1)
    expect(r.blocos[0].eventos.map((e) => e.tipo)).toEqual(['renovacao_concluida', 'saude_entrada'])
    expect(r.totais.saude.vidasAtivas).toBe(2)
  })
})

describe('ordem dentro do bloco e totais gerais', () => {
  it('eventos em ordem cronológica; no mesmo dia, na ordem lógica (cotação, contrato, PDF)', () => {
    const c = cliente('Ana')
    const q = criarCotacao(db, { clienteId: c, produto: 'automovel', origem: 'whatsapp' }, '2026-12-10')
    const k = fecharCotacao(db, q.id, { clienteId: c, produto: 'automovel', seguradora: 'Azul', fim: '2027-12-10' }, '2026-12-10')
    doc(c, { contratoId: k.id, criadoEm: '2026-12-10', nome: 'apolice.pdf' })
    abrirSinistro(db, { contratoId: k.id, data: '2026-12-02', tipo: 'Colisão' }, '2026-12-09')
    expect(textos(relatorio().blocos[0])).toEqual([
      '2026-12-09 sinistro_aberto', '2026-12-10 cotacao_criada', '2026-12-10 cotacao_fechada', '2026-12-10 pdf'
    ])
  })
  it('totais somam o mês inteiro, de todos os clientes', () => {
    const a = cliente('Ana')
    const b = cliente('Bia')
    contrato(a, 'automovel', '2026-12-02')
    contrato(b, 'celular', '2026-12-03')
    criarCotacao(db, { clienteId: a, produto: 'vida', origem: 'whatsapp' }, '2026-12-04')
    expect(relatorio().totais).toMatchObject({ contratosNovos: 2, cotacoesAbertas: 1 })
    expect(relatorio().vazio).toBe(false)
  })
})
