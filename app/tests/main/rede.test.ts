// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { urlPermitida } from '@/main/rede'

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
