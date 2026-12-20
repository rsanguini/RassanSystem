import { ipcMain } from 'electron'
import type { Api } from '@/shared/api'
import { criarServicoAcesso, type ServicoAcesso } from './acesso'
import { RAIZ_DADOS } from './config'
import { hojeISO } from '@/shared/data'
import { achaDuplicado, atualizarCliente, buscarClientes, criarCliente, obterCliente } from './repos/clientes'
import { listarLixeira, moverParaLixeira, restaurarCliente } from './repos/lixeira'

export const CANAIS: (keyof Api)[] = [
  'estadoInicial', 'criarAcesso', 'entrar', 'entrarComCodigo', 'trocarSenha',
  'listarClientes', 'obterCliente', 'criarCliente', 'atualizarCliente', 'buscarDuplicado',
  'moverParaLixeira', 'listarLixeira', 'restaurarCliente'
]

/** Registra a API no ipcMain e devolve o serviço de acesso (dono do Db aberto). */
export function registrarIpc(): ServicoAcesso {
  const acesso = criarServicoAcesso(RAIZ_DADOS)
  const db = () => acesso.obterDb()
  const api: Api = {
    ...acesso,
    listarClientes: async (f, hoje) => buscarClientes(db(), f, hoje),
    obterCliente: async (id) => obterCliente(db(), id),
    criarCliente: async (d) => criarCliente(db(), d, hojeISO()),
    atualizarCliente: async (id, d) => atualizarCliente(db(), id, d, hojeISO()),
    buscarDuplicado: async (doc, ignorarId) => achaDuplicado(db(), doc, ignorarId),
    moverParaLixeira: async (id) => moverParaLixeira(db(), id, hojeISO()),
    listarLixeira: async () => listarLixeira(db(), hojeISO()),
    restaurarCliente: async (id) => restaurarCliente(db(), id, hojeISO())
  }
  for (const canal of CANAIS) {
    ipcMain.handle(`api:${canal}`, (_evento, ...args: unknown[]) =>
      (api[canal] as (...a: unknown[]) => unknown)(...args)
    )
  }
  return acesso
}
