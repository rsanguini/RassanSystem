// @vitest-environment node
/**
 * Fluxo completo (Passo 1 da Tarefa 13), do primeiro acesso ao backup, com dados de exemplo.
 *
 * O QUE EXERCITA: o serviço de acesso (criptografia real: SQLCipher + chaves.json), os repositórios, o
 * armazenamento de PDF em pastas temporárias e o serviço de backup, tudo com banco criptografado real e as
 * MESMAS funções que os handlers de src/main/ipc.ts chamam (o ipc.ts só acrescenta `hojeISO()`).
 * O QUE NÃO EXERCITA: janela, React, preload, ipcMain/diálogos do Electron e o Windows (caminhos C:\Rassan,
 * bloqueio de arquivos, agendador real). As telas têm testes próprios em tests/ui com `window.api` simulado.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { criarServicoAcesso, type ServicoAcesso } from '@/main/acesso'
import { anexarPdf, caminhoDoDocumento } from '@/main/arquivos'
import { verificarCopia } from '@/main/backup'
import { NOME_BANCO, NOME_CHAVES } from '@/main/config'
import { criarCliente, buscarClientes } from '@/main/repos/clientes'
import { criarContrato, listarContratos } from '@/main/repos/contratos'
import { listarDocumentos } from '@/main/repos/documentos'
import { listarLixeira, moverParaLixeira, restaurarCliente } from '@/main/repos/lixeira'
import { contarInicio, listarRenovaveis, marcarRenovacao } from '@/main/repos/renovacoes'
import { abrirSinistro, listarSinistros, mudarSituacaoSinistro } from '@/main/repos/sinistros'
import { criarServicoBackup } from '@/main/servicoBackup'

const HOJE = '2026-12-20'
const AGORA = '2026-12-20T12:30'

let raiz: string, dados: string, clientes: string, backups: string, externo: string, origens: string
let acesso: ServicoAcesso

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'rassan-fluxo-'))
  dados = join(raiz, 'Dados')
  clientes = join(raiz, 'Clientes')
  backups = join(raiz, 'Backups')
  externo = join(raiz, 'DiscoExterno')
  origens = join(raiz, 'Downloads')
  for (const p of [externo, origens]) mkdirSync(p)
  acesso = criarServicoAcesso(dados)
})
afterEach(() => {
  acesso.fechar()
  rmSync(raiz, { recursive: true, force: true })
})

describe('fluxo completo com dados de exemplo', () => {
  it('criar acesso → cliente com seguro de automóvel → PDF → Início → renovação → sinistro → Lixeira → backup', async () => {
    // 1. primeiro acesso: cria senha, banco criptografado e código de recuperação
    expect(await acesso.estadoInicial()).toBe('primeiro_acesso')
    const { codigoRecuperacao } = await acesso.criarAcesso('senha-de-exemplo-1')
    expect(codigoRecuperacao).toMatch(/^([A-Z0-9]{5}-){4}[A-Z0-9]{5}$/)
    expect(acesso.aberto()).toBe(true)
    expect(readFileSync(join(dados, NOME_BANCO)).subarray(0, 15).toString('latin1')).not.toBe('SQLite format 3')
    const db = acesso.obterDb()

    // 2. cliente (nome com acento e caractere proibido em pasta) com contrato de automóvel vencendo em 21 dias
    const cliente = criarCliente(db, { tipo: 'pessoa', nome: 'João da Conceição: Silva', telefone: '(11) 98888-7777' }, HOJE)
    const contrato = criarContrato(db, {
      clienteId: cliente.id, produto: 'automovel', seguradora: 'Porto Seguro', numeroApolice: 'AP-123',
      inicio: '2026-01-10', fim: '2027-01-10', premio: 2890.5, camposProduto: { placa: 'ABC1D23' }
    }, HOJE)
    expect(buscarClientes(db, {}, HOJE).map((c) => c.nome)).toEqual(['João da Conceição: Silva'])
    const [naFicha] = listarContratos(db, cliente.id, HOJE)
    expect(naFicha).toMatchObject({ id: contrato.id, dias: 21, faixa: expect.any(String) })

    // 3. anexa a apólice em PDF: vai para C:\Rassan\Clientes\<Cliente>\<Produto - detalhe>\AAAA-MM-DD_Tipo_Seguradora.pdf
    const origem = join(origens, 'apolice.pdf')
    writeFileSync(origem, Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(2000)]))
    const doc = await anexarPdf(db, clientes, {
      clienteId: cliente.id, contratoId: contrato.id, origem, tipo: 'apolice', data: '2026-01-10', seguradora: 'Porto Seguro'
    })
    const arquivoPdf = caminhoDoDocumento(clientes, doc.caminhoRelativo)
    expect(existsSync(arquivoPdf)).toBe(true)
    expect(basename(arquivoPdf)).toBe('2026-01-10_Apolice_PortoSeguro.pdf')
    expect(relative(clientes, arquivoPdf)).not.toMatch(/[:*?"<>|]/) // só a parte dentro de Clientes (o prefixo C: é do disco)
    expect(readFileSync(arquivoPdf).equals(readFileSync(origem))).toBe(true)
    expect(listarDocumentos(db, cliente.id)).toHaveLength(1)

    // 4. Início: o vencimento aparece com até 30 dias
    expect(contarInicio(db, HOJE)).toMatchObject({ ate30: 1, de31a60: 0, vencidos: 0 })
    const renovaveis = listarRenovaveis(db, HOJE)
    expect(renovaveis).toHaveLength(1)
    expect(renovaveis[0]).toMatchObject({ contratoId: contrato.id, clienteNome: 'João da Conceição: Silva', fim: '2027-01-10', situacao: 'sem_contato' })

    // 5. marca a renovação como "em negociação"
    marcarRenovacao(db, contrato.id, 'em_negociacao')
    expect(listarRenovaveis(db, HOJE)[0].situacao).toBe('em_negociacao')

    // 6. abre um sinistro e muda a situação
    const sinistro = abrirSinistro(db, { contratoId: contrato.id, data: '2026-12-18', tipo: 'Colisão', descricao: 'Batida leve no estacionamento' }, HOJE)
    expect(listarSinistros(db)).toHaveLength(1)
    mudarSituacaoSinistro(db, sinistro.id, 'em_analise', HOJE)
    expect(listarSinistros(db)[0]).toMatchObject({ id: sinistro.id, situacao: 'em_analise' })

    // 7. Lixeira: sai das listas, o PDF continua no disco; restaurar traz tudo de volta
    moverParaLixeira(db, cliente.id, HOJE)
    expect(buscarClientes(db, {}, HOJE)).toEqual([])
    expect(listarRenovaveis(db, HOJE)).toEqual([])
    expect(contarInicio(db, HOJE).ate30).toBe(0)
    expect(listarLixeira(db, HOJE).map((l) => l.id)).toEqual([cliente.id])
    expect(existsSync(arquivoPdf)).toBe(true)
    restaurarCliente(db, cliente.id, HOJE)
    expect(listarLixeira(db, HOJE)).toEqual([])
    expect(buscarClientes(db, {}, HOJE)).toHaveLength(1)
    expect(contarInicio(db, HOJE).ate30).toBe(1)
    expect(listarRenovaveis(db, HOJE)[0]).toMatchObject({ contratoId: contrato.id, situacao: 'em_negociacao' })

    // 8. backup (pasta local + disco externo) e conferência da cópia
    const servico = criarServicoBackup({ acesso, raizDados: dados, raizClientes: clientes, pastaBackups: backups, agora: () => AGORA })
    expect(servico.definirPastaExterna(externo)).toBe(true)
    const r = await servico.fazerAgora()
    expect(r).toMatchObject({ local: true, externo: true, conferido: true, falhasPdf: 0, pdfsCopiados: 2 })
    expect(r.arquivo).toBe('rassan-2026-12-20-1230.db')
    for (const pasta of [backups, externo]) {
      expect(verificarCopia(join(pasta, r.arquivo), acesso.obterChave())).toBe(true)
      expect(existsSync(join(pasta, r.arquivo.replace('rassan-', 'chaves-').replace('.db', '.json')))).toBe(true)
    }
    // o PDF foi espelhado com o mesmo caminho relativo, dentro de Backups\Clientes
    const espelho = join(backups, 'Clientes', doc.caminhoRelativo)
    expect(existsSync(espelho)).toBe(true)
    expect(readFileSync(espelho).equals(readFileSync(origem))).toBe(true)
    expect(servico.listar().length).toBeGreaterThanOrEqual(1)
    expect(servico.estado().ultimoLocal).not.toBeNull()
    // dados e chaves seguem em Dados (nunca dentro da pasta de instalação)
    expect(existsSync(join(dados, NOME_CHAVES))).toBe(true)
    expect(dirname(join(dados, NOME_BANCO))).toBe(dados)

    // 9. fechar e entrar de novo com a senha: tudo continua lá
    acesso.fechar()
    const outro = criarServicoAcesso(dados)
    try {
      expect(await outro.estadoInicial()).toBe('bloqueado')
      expect(await outro.entrar('senha-errada-xxx')).toMatchObject({ ok: false })
      expect(await outro.entrar('senha-de-exemplo-1')).toEqual({ ok: true })
      expect(buscarClientes(outro.obterDb(), {}, HOJE)).toHaveLength(1)
    } finally {
      outro.fechar()
    }
  })
})
