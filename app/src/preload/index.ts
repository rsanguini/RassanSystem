import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '@/shared/api'

const chamar =
  (canal: keyof Api) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`api:${canal}`, ...args)

const api: Api = {
  estadoInicial: chamar('estadoInicial') as Api['estadoInicial'],
  criarAcesso: chamar('criarAcesso') as Api['criarAcesso'],
  entrar: chamar('entrar') as Api['entrar'],
  entrarComCodigo: chamar('entrarComCodigo') as Api['entrarComCodigo'],
  trocarSenha: chamar('trocarSenha') as Api['trocarSenha']
}

contextBridge.exposeInMainWorld('api', api)
