// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const yml = readFileSync(join(__dirname, '..', '..', 'electron-builder.yml'), 'utf8').replace(/\r\n/g, '\n')

describe('electron-builder.yml', () => {
  it('não recompila o módulo nativo (N-API com prebuild win32-x64) e deixa o .node fora do asar', () => {
    expect(yml).toMatch(/^npmRebuild: false$/m)
    expect(yml).toMatch(/^asarUnpack:\n\s+- '\*\*\/\*\.node'$/m)
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', '..', 'node_modules', 'better-sqlite3-multiple-ciphers', 'package.json'), 'utf8'))
    expect(pkg.gypfile).toBe(false)
  })
})
