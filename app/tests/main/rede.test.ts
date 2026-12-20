// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { navegacaoPermitida, urlPermitida } from '@/main/rede'

const empacotado = { empacotado: true, urlDev: null }
const dev = { empacotado: false, urlDev: 'http://localhost:5173/' }

describe('urlPermitida (defesa extra contra rede)', () => {
  it('permite arquivos locais, devtools e data:', () => {
    expect(urlPermitida('file:///C:/Program%20Files/Rassan/resources/app.asar/out/renderer/index.html', empacotado)).toBe(true)
    expect(urlPermitida('devtools://devtools/bundled/devtools_app.html', dev)).toBe(true)
    expect(urlPermitida('data:image/png;base64,AAAA', empacotado)).toBe(true)
  })

  it('bloqueia qualquer endereço da internet', () => {
    for (const u of [
      'https://example.com/', 'http://example.com/x.js', 'ws://example.com/', 'wss://example.com/',
      'ftp://example.com/a', 'https://fonts.googleapis.com/css', 'http://127.0.0.1:8080/', 'http://localhost:5173/'
    ]) expect(urlPermitida(u, empacotado), u).toBe(false)
  })

  it('o servidor de desenvolvimento só vale fora do pacote e só na mesma origem', () => {
    expect(urlPermitida('http://localhost:5173/src/main.tsx', dev)).toBe(true)
    expect(urlPermitida('ws://localhost:5173/', dev)).toBe(true)
    expect(urlPermitida('http://localhost:5174/', dev)).toBe(false)
    expect(urlPermitida('https://example.com/', dev)).toBe(false)
    // pacote com variável de ambiente forjada: ignora o servidor de desenvolvimento
    expect(urlPermitida('http://localhost:5173/', { empacotado: true, urlDev: 'http://localhost:5173/' })).toBe(false)
  })

  it('texto que não é URL é recusado', () => {
    expect(urlPermitida('', empacotado)).toBe(false)
    expect(urlPermitida('não é url', dev)).toBe(false)
    expect(urlPermitida('javascript:alert(1)', dev)).toBe(false)
  })
})

describe('file: só local', () => {
  it('recusa UNC/host remoto, aceita host vazio', () => {
    expect(urlPermitida('file://servidor/share/a.html', empacotado)).toBe(false)
    expect(urlPermitida('file:///C:/a.html', empacotado)).toBe(true)
  })
})

describe('navegacaoPermitida (will-navigate)', () => {
  const atual = 'file:///C:/Users/x/AppData/Local/Programs/app.asar/out/renderer/index.html'
  it('só a própria página ou mudança de #', () => {
    expect(navegacaoPermitida(atual, atual, empacotado)).toBe(true)
    expect(navegacaoPermitida(`${atual}#/clientes`, atual, empacotado)).toBe(true)
  })
  it('outro arquivo local (ex.: PDF solto na janela) é recusado', () => {
    expect(navegacaoPermitida('file:///C:/Rassan/Clientes/a.pdf', atual, empacotado)).toBe(false)
    expect(navegacaoPermitida('file:///C:/outra/index.html', atual, empacotado)).toBe(false)
  })
  it('internet e UNC recusados mesmo com a mesma "página"', () => {
    expect(navegacaoPermitida('https://example.com/', atual, empacotado)).toBe(false)
    expect(navegacaoPermitida('file://srv/x/index.html', 'file://srv/x/index.html', empacotado)).toBe(false)
  })
  it('em desenvolvimento, recarregar o servidor dev vale', () => {
    expect(navegacaoPermitida('http://localhost:5173/', 'http://localhost:5173/', dev)).toBe(true)
    expect(navegacaoPermitida('http://localhost:5173/outra', 'http://localhost:5173/', dev)).toBe(false)
  })
})
