// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  criarChaves,
  abrirComSenha,
  abrirComCodigo,
  trocarSenha,
  SenhaIncorreta,
  ArquivoChavesInvalido,
  CodigoIncorreto
} from '@/main/cripto'

const SENHA = 'Senha Segura 123!'

describe('cripto', () => {
  it('senha correta devolve a mesma chave mestra', () => {
    const { chaveMestra, arquivo } = criarChaves(SENHA)
    expect(chaveMestra).toHaveLength(32)
    expect(abrirComSenha(arquivo, SENHA).equals(chaveMestra)).toBe(true)
  })

  it('senha errada lança SenhaIncorreta', () => {
    const { arquivo } = criarChaves(SENHA)
    expect(() => abrirComSenha(arquivo, 'outra')).toThrow(SenhaIncorreta)
  })

  it('arquivo adulterado lança SenhaIncorreta (nunca erro cru)', () => {
    const { arquivo } = criarChaves(SENHA)
    const buf = Buffer.from(arquivo.chaveMestraPorSenha, 'base64')
    buf[buf.length - 20] ^= 1
    const adulterado = { ...arquivo, chaveMestraPorSenha: buf.toString('base64') }
    expect(() => abrirComSenha(adulterado, SENHA)).toThrow(SenhaIncorreta)
  })

  it('código de recuperação: 5 grupos de 5 sem 0O1I', () => {
    const { codigoRecuperacao } = criarChaves(SENHA)
    expect(codigoRecuperacao).toMatch(/^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/)
    expect(codigoRecuperacao).not.toMatch(/[0O1I]/)
  })

  it('código aceita minúsculas, sem hífens e com espaços', () => {
    const { chaveMestra, arquivo, codigoRecuperacao } = criarChaves(SENHA)
    expect(abrirComCodigo(arquivo, codigoRecuperacao).equals(chaveMestra)).toBe(true)
    expect(abrirComCodigo(arquivo, codigoRecuperacao.toLowerCase()).equals(chaveMestra)).toBe(true)
    expect(abrirComCodigo(arquivo, codigoRecuperacao.replace(/-/g, ' ')).equals(chaveMestra)).toBe(true)
    expect(abrirComCodigo(arquivo, codigoRecuperacao.replace(/-/g, '')).equals(chaveMestra)).toBe(true)
  })

  it('código errado ou adulterado lança CodigoIncorreto', () => {
    const { arquivo, codigoRecuperacao } = criarChaves(SENHA)
    expect(() => abrirComCodigo(arquivo, 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA')).toThrow(CodigoIncorreto)
    expect(() => abrirComCodigo(arquivo, '')).toThrow(CodigoIncorreto)
    const buf = Buffer.from(arquivo.chaveMestraPorCodigo, 'base64')
    buf[20] ^= 1
    expect(() =>
      abrirComCodigo({ ...arquivo, chaveMestraPorCodigo: buf.toString('base64') }, codigoRecuperacao)
    ).toThrow(CodigoIncorreto)
  })

  it('erros têm name e são instanceof Error', () => {
    expect(new SenhaIncorreta()).toBeInstanceOf(Error)
    expect(new SenhaIncorreta().name).toBe('SenhaIncorreta')
    expect(new CodigoIncorreto().name).toBe('CodigoIncorreto')
  })

  it('trocarSenha: antiga falha, nova abre a mesma chave, sal novo, código intacto', () => {
    const { chaveMestra, arquivo, codigoRecuperacao } = criarChaves(SENHA)
    const novo = trocarSenha(arquivo, chaveMestra, 'NovaSenha456')
    expect(() => abrirComSenha(novo, SENHA)).toThrow(SenhaIncorreta)
    expect(abrirComSenha(novo, 'NovaSenha456').equals(chaveMestra)).toBe(true)
    expect(novo.salSenha).not.toBe(arquivo.salSenha)
    expect(novo.salCodigo).toBe(arquivo.salCodigo)
    expect(novo.chaveMestraPorCodigo).toBe(arquivo.chaveMestraPorCodigo)
    expect(abrirComCodigo(novo, codigoRecuperacao).equals(chaveMestra)).toBe(true)
    expect(arquivo.versao).toBe(1)
  })

  it('JSON do arquivo não contém chave mestra nem senha em claro', () => {
    const { chaveMestra, arquivo } = criarChaves(SENHA)
    const json = JSON.stringify(arquivo)
    expect(json).not.toContain(SENHA)
    expect(json).not.toContain(chaveMestra.toString('base64'))
    expect(json).not.toContain(chaveMestra.toString('hex'))
  })

  it('duas chamadas geram chaves mestras e códigos diferentes', () => {
    const a = criarChaves(SENHA)
    const b = criarChaves(SENHA)
    expect(a.chaveMestra.equals(b.chaveMestra)).toBe(false)
    expect(a.codigoRecuperacao).not.toBe(b.codigoRecuperacao)
    expect(a.arquivo.salSenha).not.toBe(b.arquivo.salSenha)
  })

  it('arquivo malformado lança ArquivoChavesInvalido', () => {
    const { arquivo } = criarChaves(SENHA)
    const ruins: unknown[] = [
      { ...arquivo, salSenha: undefined },
      { ...arquivo, salSenha: 123 },
      { ...arquivo, chaveMestraPorSenha: undefined },
      { ...arquivo, chaveMestraPorSenha: 'xx' },
      { ...arquivo, chaveMestraPorSenha: '!!!!' },
      { ...arquivo, salSenha: 'AAAA' },
      { ...arquivo, versao: 2 },
      { ...arquivo, versao: undefined },
      null
    ]
    for (const r of ruins) {
      expect(() => abrirComSenha(r as never, SENHA)).toThrow(ArquivoChavesInvalido)
    }
    expect(() => abrirComCodigo({ ...arquivo, salCodigo: undefined } as never, 'AAAAA')).toThrow(ArquivoChavesInvalido)
    expect(() => abrirComCodigo({ ...arquivo, chaveMestraPorCodigo: 'xx' }, 'AAAAA')).toThrow(ArquivoChavesInvalido)
    expect(() => abrirComCodigo({ ...arquivo, versao: 2 } as never, 'AAAAA')).toThrow(ArquivoChavesInvalido)
    expect(new ArquivoChavesInvalido().message).toBe(
      'O arquivo de chaves está corrompido. Use o código de recuperação ou restaure um backup.'
    )
  })

  it('trocarSenha rejeita chave mestra que não tem 32 bytes', () => {
    const { arquivo } = criarChaves(SENHA)
    expect(() => trocarSenha(arquivo, Buffer.alloc(16), 'x')).toThrow()
    expect(() => trocarSenha(arquivo, Buffer.alloc(33), 'x')).toThrow()
  })
})
