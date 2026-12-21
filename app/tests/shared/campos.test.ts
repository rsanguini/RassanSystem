import { describe, expect, it } from 'vitest'
import {
  cepValido, cnpjValido, cpfValido, dataBRParaISO, emailValido, erroCep, erroDocumento, erroEmail, erroPlaca, erroTelefone,
  exibirDocumento, exibirPlaca, exibirTelefone, formatarPremio, lerPremio, mascaraCep, mascaraCnpj, mascaraCpf,
  mascaraData, mascaraDocumento, mascaraPlaca, mascaraTelefone, normalizarPlaca, placaValida, semContato, telefoneValido,
  CONTATO_PROVISORIO, documentoParcial
} from '@/shared/campos'

describe('telefone', () => {
  it.each([
    ['', ''],
    ['1', '+55 (1'],
    ['11', '+55 (11'],
    ['119', '+55 (11) 9'],
    ['11912', '+55 (11) 912'],
    ['119123456', '+55 (11) 91234-56'],
    ['11912345678', '+55 (11) 91234-5678'],
    ['1112345678', '+55 (11) 1234-5678'],
    ['11 91234-5678', '+55 (11) 91234-5678'],
    ['+55 11 91234-5678', '+55 (11) 91234-5678'],
    ['5511912345678', '+55 (11) 91234-5678'],
    ['+55 (11) 1234-5678', '+55 (11) 1234-5678'],
    ['011912345678', '+55 (11) 91234-5678'],
    ['55912345678', '+55 (55) 91234-5678'],
    ['+55 (11', '+55 (11'],
    ['+55 (', ''],
    ['+5', ''],
    ['abc', ''],
    ['119123456789999', '+55 (11) 91234-5678']
  ])('máscara %j → %j', (entrada, saida) => {
    expect(mascaraTelefone(entrada)).toBe(saida)
  })

  it('a máscara é idempotente', () => {
    const m = mascaraTelefone('11912345678')
    expect(mascaraTelefone(m)).toBe(m)
  })

  it.each([
    ['+55 (11) 91234-5678', true],
    ['11912345678', true],
    ['(11) 91234-5678', true],
    ['+55 (11) 1234-5678', true],
    ['1112345678', true],
    ['+55 (11) 1234-567', false],
    ['+55 (11) 91234-567', false],
    ['11 8123-45678', false],
    ['+55 (10) 91234-5678', false],
    ['+55 (11) 81234-5678', false], // 9 dígitos têm de começar com 9
    ['', false],
    ['Não informado', false]
  ])('telefoneValido(%j) = %j', (entrada, esperado) => {
    expect(telefoneValido(entrada)).toBe(esperado)
  })

  it('erro: vazio é aceito; incompleto traz a mensagem', () => {
    expect(erroTelefone('')).toBe('')
    expect(erroTelefone('  ')).toBe('')
    expect(erroTelefone('+55 (11) 91234-5678')).toBe('')
    expect(erroTelefone('+55 (11) 9123')).toBe('Telefone incompleto. Use DDD + número, ex.: (11) 91234-5678')
  })

  it('exibição formata o que for válido e deixa o resto como está', () => {
    expect(exibirTelefone('11 98888-7777')).toBe('+55 (11) 98888-7777')
    expect(exibirTelefone('1133334444')).toBe('+55 (11) 3333-4444')
    expect(exibirTelefone('Não informado')).toBe('Não informado')
    expect(exibirTelefone('1')).toBe('1')
    expect(exibirTelefone(null)).toBe('')
  })
})

describe('CPF', () => {
  it('máscara progressiva', () => {
    expect(mascaraCpf('')).toBe('')
    expect(mascaraCpf('123')).toBe('123')
    expect(mascaraCpf('1234')).toBe('123.4')
    expect(mascaraCpf('123456')).toBe('123.456')
    expect(mascaraCpf('1234567')).toBe('123.456.7')
    expect(mascaraCpf('123456789')).toBe('123.456.789')
    expect(mascaraCpf('1234567890')).toBe('123.456.789-0')
    expect(mascaraCpf('12345678909')).toBe('123.456.789-09')
    expect(mascaraCpf('123.456.789-09999')).toBe('123.456.789-09')
    expect(mascaraCpf('abc')).toBe('')
  })
  it('valida tamanho e dígitos verificadores', () => {
    expect(cpfValido('123.456.789-09')).toBe(true)
    expect(cpfValido('12345678909')).toBe(true)
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('123.456.789-10')).toBe(false)
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(cpfValido('00000000000')).toBe(false)
    expect(cpfValido('123.456.789-0')).toBe(false)
    expect(cpfValido('')).toBe(false)
  })
})

describe('CNPJ', () => {
  it('máscara progressiva', () => {
    expect(mascaraCnpj('12')).toBe('12')
    expect(mascaraCnpj('123')).toBe('12.3')
    expect(mascaraCnpj('12345')).toBe('12.345')
    expect(mascaraCnpj('123456')).toBe('12.345.6')
    expect(mascaraCnpj('12345678')).toBe('12.345.678')
    expect(mascaraCnpj('123456789')).toBe('12.345.678/9')
    expect(mascaraCnpj('123456780001')).toBe('12.345.678/0001')
    expect(mascaraCnpj('1234567800019')).toBe('12.345.678/0001-9')
    expect(mascaraCnpj('11222333000181')).toBe('11.222.333/0001-81')
    expect(mascaraCnpj('112223330001819999')).toBe('11.222.333/0001-81')
  })
  it('valida tamanho e dígitos verificadores', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11222333000181')).toBe(true)
    expect(cnpjValido('11.222.333/0001-82')).toBe(false)
    expect(cnpjValido('11.111.111/1111-11')).toBe(false)
    expect(cnpjValido('11.222.333/0001-8')).toBe(false)
    expect(cnpjValido('')).toBe(false)
  })
})

describe('documento (CPF ou CNPJ)', () => {
  it('pelo tipo do cliente quando existe; senão pela quantidade de dígitos', () => {
    expect(mascaraDocumento('12345678909', 'pessoa')).toBe('123.456.789-09')
    expect(mascaraDocumento('12345678909', 'empresa')).toBe('12.345.678/909')
    expect(mascaraDocumento('123456789012', 'pessoa')).toBe('123.456.789-01')
    expect(mascaraDocumento('12345678909')).toBe('123.456.789-09')
    expect(mascaraDocumento('123456789012')).toBe('12.345.678/9012')
  })
  it('erros em pt-BR', () => {
    expect(erroDocumento('', 'pessoa')).toBe('')
    expect(erroDocumento('123.456', 'pessoa')).toBe('CPF incompleto')
    expect(erroDocumento('123.456.789-10', 'pessoa')).toBe('CPF inválido')
    expect(erroDocumento('111.111.111-11', 'pessoa')).toBe('CPF inválido')
    expect(erroDocumento('123.456.789-09', 'pessoa')).toBe('')
    expect(erroDocumento('11.222', 'empresa')).toBe('CNPJ incompleto')
    expect(erroDocumento('11.222.333/0001-82', 'empresa')).toBe('CNPJ inválido')
    expect(erroDocumento('11.222.333/0001-81', 'empresa')).toBe('')
    expect(erroDocumento('11222333000181', 'pessoa')).toBe('CPF inválido')
    expect(erroDocumento('12345', undefined)).toBe('CPF incompleto')
    expect(erroDocumento('1234567890123', undefined)).toBe('CNPJ incompleto')
  })
  it('exibição formata dígitos soltos e preserva o que não reconhece', () => {
    expect(exibirDocumento('12345678909')).toBe('123.456.789-09')
    expect(exibirDocumento('11222333000181')).toBe('11.222.333/0001-81')
    expect(exibirDocumento('123.456.789-09')).toBe('123.456.789-09')
    expect(exibirDocumento('ISENTO')).toBe('ISENTO')
    expect(exibirDocumento('12345')).toBe('12345')
    expect(exibirDocumento(null)).toBe('')
  })
})

describe('CEP', () => {
  it('máscara e validade', () => {
    expect(mascaraCep('13201')).toBe('13201')
    expect(mascaraCep('132010')).toBe('13201-0')
    expect(mascaraCep('13201000999')).toBe('13201-000')
    expect(cepValido('13201-000')).toBe(true)
    expect(cepValido('13201-00')).toBe(false)
    expect(erroCep('')).toBe('')
    expect(erroCep('13201-0')).toBe('CEP incompleto')
  })
})

describe('e-mail', () => {
  it('validade básica', () => {
    expect(emailValido('a@b.co')).toBe(true)
    expect(emailValido('maria.silva+x@empresa.com.br')).toBe(true)
    expect(emailValido('maria@')).toBe(false)
    expect(emailValido('maria@empresa')).toBe(false)
    expect(emailValido('maria empresa@x.com')).toBe(false)
    expect(erroEmail('')).toBe('')
    expect(erroEmail('abc')).toBe('E-mail inválido. Ex.: nome@empresa.com.br')
    expect(erroEmail('a@b.com')).toBe('')
  })
})

describe('placa', () => {
  it('normaliza para maiúsculas, sem separador, até 7 caracteres', () => {
    expect(normalizarPlaca('abc-1d23')).toBe('ABC1D23')
    expect(normalizarPlaca(' abc 1234 ')).toBe('ABC1234')
    expect(normalizarPlaca('abc1d23xx')).toBe('ABC1D23')
  })
  it('máscara com hífen e validade (antiga e Mercosul)', () => {
    expect(mascaraPlaca('abc')).toBe('ABC')
    expect(mascaraPlaca('abc1')).toBe('ABC-1')
    expect(mascaraPlaca('abc1d23')).toBe('ABC-1D23')
    expect(placaValida('ABC-1D23')).toBe(true)
    expect(placaValida('abc1234')).toBe(true)
    expect(placaValida('AB-1234')).toBe(false)
    expect(placaValida('ABC-12')).toBe(false)
    expect(placaValida('ABCD123')).toBe(false)
    expect(placaValida('ABC1D23X')).toBe(false)
    expect(erroPlaca('')).toBe('')
    expect(erroPlaca('ABC-12')).toBe('Placa inválida. Use ABC-1D23 ou ABC-1234')
    expect(exibirPlaca('abc1d23')).toBe('ABC-1D23')
    expect(exibirPlaca('sem placa')).toBe('sem placa')
  })
})

describe('prêmio', () => {
  it('lê o formato brasileiro', () => {
    expect(lerPremio('1.234,56')).toBe(1234.56)
    expect(lerPremio('R$ 1.234,56')).toBe(1234.56)
    expect(lerPremio('')).toBeUndefined()
    expect(lerPremio('1,234.56')).toBeNaN()
  })
  it('formata em R$', () => {
    expect(formatarPremio(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50')
    expect(formatarPremio(0).replace(/\s/g, ' ')).toBe('R$ 0,00')
  })
})

describe('data digitada', () => {
  it('máscara dd/mm/aaaa', () => {
    expect(mascaraData('1')).toBe('1')
    expect(mascaraData('123')).toBe('12/3')
    expect(mascaraData('12032027')).toBe('12/03/2027')
    expect(mascaraData('120320279')).toBe('12/03/2027')
  })
  it('converte para ISO só se a data existe no calendário', () => {
    expect(dataBRParaISO('12/03/2027')).toBe('2027-03-12')
    expect(dataBRParaISO('29/02/2028')).toBe('2028-02-29')
    expect(dataBRParaISO('29/02/2027')).toBeNull()
    expect(dataBRParaISO('31/04/2027')).toBeNull()
    expect(dataBRParaISO('12/03/27')).toBeNull()
    expect(dataBRParaISO('')).toBeNull()
  })
})

describe('semContato', () => {
  it('é verdade sem telefone e sem e-mail, ou só com o contato provisório da importação', () => {
    expect(semContato(null, null)).toBe(true)
    expect(semContato('', '  ')).toBe(true)
    expect(semContato(undefined, undefined)).toBe(true)
    expect(semContato(CONTATO_PROVISORIO, null)).toBe(true)
  })
  it('é falso com telefone ou e-mail de verdade', () => {
    expect(semContato('+55 (11) 98888-7777', null)).toBe(false)
    expect(semContato(null, 'a@b.com')).toBe(false)
    expect(semContato(CONTATO_PROVISORIO, 'a@b.com')).toBe(false)
  })
})

describe('documentoParcial', () => {
  it('esconde o começo e o fim de CPF e CNPJ, com ou sem pontuação', () => {
    expect(documentoParcial('123.456.789-09')).toBe('***.456.789-**')
    expect(documentoParcial('12345678909')).toBe('***.456.789-**')
    expect(documentoParcial('11.222.333/0001-81')).toBe('**.222.333/****-**')
    expect(documentoParcial('1234567')).toBe('***67')
    expect(documentoParcial(null)).toBe('')
  })
})
