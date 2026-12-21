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

/** Pasta dos backups (banco datado, chaves e espelho dos PDFs). No Windows é sempre C:\Rassan\Backups (spec). */
export const RAIZ_BACKUPS =
  process.platform === 'win32' ? 'C:\\Rassan\\Backups' : join(homedir(), 'Rassan', 'Backups')

/** Configuração do backup (pasta do disco externo). Não é segredo; fica em RAIZ_DADOS. */
export const NOME_CONFIG_BACKUP = 'config-backup.json'

/** Pasta dos relatórios mensais em PDF. No Windows é sempre C:\Rassan\Relatórios; fora dele, só para desenvolvimento. */
export const RAIZ_RELATORIOS =
  process.platform === 'win32' ? 'C:\\Rassan\\Relatórios' : join(homedir(), 'Rassan', 'Relatórios')
