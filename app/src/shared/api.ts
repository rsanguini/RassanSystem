import type { Cliente, FiltroClientes, ItemLixeira, NovoCliente, ResumoCliente } from './tipos'

export type MotivoEntrada = 'senha_incorreta' | 'banco_ilegivel' | 'chaves_invalidas'

export type ResultadoEntrada = { ok: true } | { ok: false; motivo: MotivoEntrada }

export type ResultadoEntradaCodigo =
  | { ok: true }
  | { ok: false; motivo: 'codigo_incorreto' | 'senha_curta' | 'banco_ilegivel' | 'chaves_invalidas' }

export type ResultadoTrocaSenha =
  | { ok: true }
  | { ok: false; motivo: 'senha_incorreta' | 'senha_curta' | 'chaves_invalidas' }

export const SENHA_MINIMA = 8

/** Contrato único entre main (ipc) e renderer (window.api). Tarefas futuras estendem esta interface. */
export interface Api {
  estadoInicial(): Promise<'primeiro_acesso' | 'bloqueado'>
  criarAcesso(senha: string): Promise<{ codigoRecuperacao: string }>
  entrar(senha: string): Promise<ResultadoEntrada>
  entrarComCodigo(codigo: string, novaSenha: string): Promise<ResultadoEntradaCodigo>
  trocarSenha(atual: string, nova: string): Promise<ResultadoTrocaSenha>
  // Clientes e Lixeira. `hoje` é AAAA-MM-DD local (hojeISO). As operações da Lixeira usam o "hoje" do main.
  listarClientes(filtro: FiltroClientes, hoje: string): Promise<ResumoCliente[]>
  obterCliente(id: number): Promise<Cliente | null>
  criarCliente(dados: NovoCliente): Promise<Cliente>
  atualizarCliente(id: number, dados: NovoCliente): Promise<Cliente>
  /** Outro cliente com o mesmo CPF/CNPJ (só dígitos), ou null. `ignorarId` serve para a edição. */
  buscarDuplicado(documento: string, ignorarId?: number): Promise<Cliente | null>
  moverParaLixeira(id: number): Promise<void>
  listarLixeira(): Promise<ItemLixeira[]>
  restaurarCliente(id: number): Promise<void>
}
