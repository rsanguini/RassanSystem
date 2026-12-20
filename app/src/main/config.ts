import { homedir } from 'node:os'
import { join } from 'node:path'

/** Pasta do banco e das chaves. No Windows é sempre C:\Rassan\Dados (spec); fora dele, só para desenvolvimento. */
export const RAIZ_DADOS =
  process.platform === 'win32' ? 'C:\\Rassan\\Dados' : join(homedir(), 'Rassan', 'Dados')

export const NOME_BANCO = 'rassan.db'
export const NOME_CHAVES = 'chaves.json'

/** Pasta dos PDFs dos clientes. No Windows é sempre C:\Rassan\Clientes (spec); fora dele, só para desenvolvimento. */
export const RAIZ_CLIENTES =
  process.platform === 'win32' ? 'C:\\Rassan\\Clientes' : join(homedir(), 'Rassan', 'Clientes')
