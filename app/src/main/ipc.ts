import { ipcMain } from 'electron'
import type { Api } from '@/shared/api'
import { criarServicoAcesso, type ServicoAcesso } from './acesso'
import { RAIZ_DADOS } from './config'

export const CANAIS: (keyof Api)[] = ['estadoInicial', 'criarAcesso', 'entrar', 'entrarComCodigo', 'trocarSenha']

/** Registra a API no ipcMain e devolve o serviço de acesso (dono do Db aberto). */
export function registrarIpc(): ServicoAcesso {
  const acesso = criarServicoAcesso(RAIZ_DADOS)
  const api: Api = acesso
  for (const canal of CANAIS) {
    ipcMain.handle(`api:${canal}`, (_evento, ...args: unknown[]) =>
      (api[canal] as (...a: unknown[]) => unknown)(...args)
    )
  }
  return acesso
}
