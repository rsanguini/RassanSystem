import { useCallback, useEffect, useState } from 'react'
import { SEGURADORAS } from '@/shared/seguradoras'
import type {
  Etapa, FaixaAniversario, FaixaRenovacao, FiltroCancelados, FiltroClientes, FiltroCotacoes, FiltroLixeira, FiltroPlanosSaude,
  FiltroRenovacoes, FiltroSinistros, OrdemPlanosSaude, OrigemCotacao, Produto, SituacaoContratoFiltro, SituacaoRenovacaoFiltro,
  TipoPlanoSaude
} from '@/shared/tipos'

// ---- Memória dos filtros durante a sessão ----
// Cada tela guarda o que o usuário filtrou: sair para a ficha (ou outra tela) e voltar não perde nada.
// Só fica na memória do programa aberto; ao fechar, tudo volta ao padrão.
const guardados = new Map<string, object>()

export type ChaveFiltros = 'clientes' | 'cotacoes' | 'renovacoes' | 'sinistros' | 'cancelamentos' | 'lixeira' | 'saude'

export function lerFiltros<T extends object>(chave: ChaveFiltros, padrao: T): T {
  return { ...padrao, ...(guardados.get(chave) as Partial<T> | undefined) }
}

/** Define (por inteiro) os filtros de uma tela, por exemplo ao chegar do Início com um atalho. */
export function definirFiltros<T extends object>(chave: ChaveFiltros, valor: T): void {
  guardados.set(chave, valor)
}

/** Esquece tudo (usado nos testes e no logout). */
export function esquecerFiltros(): void {
  guardados.clear()
}

/** Estado de filtros de uma tela, lembrado entre visitas. `mudar` junta o que mudou; `limpar` volta ao padrão. */
export function useFiltros<T extends object>(
  chave: ChaveFiltros, padrao: T, inicial?: Partial<T>
): readonly [T, (parte: Partial<T>) => void, () => void] {
  const [estado, setEstado] = useState<T>(() => ({ ...lerFiltros(chave, padrao), ...inicial }))
  const mudar = useCallback((parte: Partial<T>) => {
    setEstado((atual) => {
      const novo = { ...atual, ...parte }
      guardados.set(chave, novo)
      return novo
    })
  }, [chave])
  const limpar = useCallback(() => {
    guardados.set(chave, padrao)
    setEstado(padrao)
  }, [chave, padrao])
  useEffect(() => { guardados.set(chave, estado) }) // a primeira visita também fica guardada
  return [estado, mudar, limpar] as const
}

/** Seguradoras para o seletor: as dos contratos (se a API responder) ou a lista fixa da Rassan. */
export function useSeguradoras(): string[] {
  const [lista, setLista] = useState<string[]>(SEGURADORAS)
  useEffect(() => {
    let ativo = true
    Promise.resolve()
      .then(() => window.api.listarSeguradoras())
      .then((r) => { if (ativo && Array.isArray(r) && r.length > 0) setLista(r) })
      .catch(() => undefined)
    return () => { ativo = false }
  }, [])
  return lista
}

/** Só devolve o filtro se tiver alguma coisa (chamadas sem filtro continuam iguais às de antes). */
export function ouNada<T extends object>(f: T): T | undefined {
  return Object.keys(f).length > 0 ? f : undefined
}

// ---- Clientes ----
export type ChipCliente = 'todos' | 'pessoa' | 'empresa' | 'vence30'
export interface EstadoClientes {
  texto: string
  chip: ChipCliente
  produto: Produto | ''
  seguradora: string
  situacao: SituacaoContratoFiltro | ''
  semContato: boolean
}
export const PADRAO_CLIENTES: EstadoClientes = { texto: '', chip: 'todos', produto: '', seguradora: '', situacao: '', semContato: false }

export function filtroClientes(e: EstadoClientes): FiltroClientes {
  const f: FiltroClientes = {}
  if (e.texto.trim()) f.texto = e.texto.trim()
  if (e.chip === 'pessoa' || e.chip === 'empresa') f.tipo = e.chip
  if (e.chip === 'vence30') f.vence30 = true
  if (e.produto) f.produto = e.produto
  if (e.seguradora) f.seguradora = e.seguradora
  if (e.situacao) f.situacaoContrato = e.situacao
  if (e.semContato) f.semContato = true
  return f
}

// ---- Cotações ----
export interface EstadoCotacoes {
  texto: string
  etapa: Etapa | 'aberta' | ''
  produto: Produto | ''
  origem: OrigemCotacao | ''
  seguradora: string
  retorno: 'atrasado' | 'pendente' | ''
}
export const PADRAO_COTACOES: EstadoCotacoes = { texto: '', etapa: '', produto: '', origem: '', seguradora: '', retorno: '' }

export function filtroCotacoes(e: EstadoCotacoes): FiltroCotacoes {
  const f: FiltroCotacoes = {}
  if (e.texto.trim()) f.texto = e.texto.trim()
  if (e.etapa) f.etapa = e.etapa
  if (e.produto) f.produto = e.produto
  if (e.origem) f.origem = e.origem
  if (e.seguradora) f.seguradora = e.seguradora
  if (e.retorno) f.retorno = e.retorno
  return f
}

// ---- Renovações ----
export type FaixaTela = FaixaRenovacao | 'todas'
export interface EstadoRenovacoes {
  texto: string
  seguradora: string
  faixa: FaixaTela
  situacao: SituacaoRenovacaoFiltro | 'todas'
  produto: Produto | 'todos'
}
export const PADRAO_RENOVACOES: EstadoRenovacoes = { texto: '', seguradora: '', faixa: 'todas', situacao: 'todas', produto: 'todos' }

/** O que vai para o main: só texto e seguradora (faixa, situação e produto são os botões da tela, que respondem na hora). */
export function filtroRenovacoes(e: EstadoRenovacoes): FiltroRenovacoes {
  const f: FiltroRenovacoes = {}
  if (e.texto.trim()) f.texto = e.texto.trim()
  if (e.seguradora) f.seguradora = e.seguradora
  return f
}

// ---- Sinistros ----
export type ChipSinistro = 'andamento' | 'encerrados' | 'todos'
export interface EstadoSinistros {
  texto: string
  situacao: ChipSinistro
  produto: Produto | ''
  seguradora: string
}
export const PADRAO_SINISTROS: EstadoSinistros = { texto: '', situacao: 'andamento', produto: '', seguradora: '' }

/** A situação (Em andamento / Encerrados / Todos) continua nos botões da tela; o main recebe texto, produto e seguradora. */
export function filtroSinistros(e: EstadoSinistros): FiltroSinistros {
  const f: FiltroSinistros = {}
  if (e.texto.trim()) f.texto = e.texto.trim()
  if (e.produto) f.produto = e.produto
  if (e.seguradora) f.seguradora = e.seguradora
  return f
}

// ---- Cancelamentos ----
export interface EstadoCancelamentos {
  texto: string
  tipo: 'cancelado' | 'nao_renovou' | ''
  produto: Produto | ''
}
export const PADRAO_CANCELAMENTOS: EstadoCancelamentos = { texto: '', tipo: '', produto: '' }

export function filtroCancelamentos(e: EstadoCancelamentos): FiltroCancelados {
  const f: FiltroCancelados = {}
  if (e.texto.trim()) f.texto = e.texto.trim()
  if (e.tipo) f.tipo = e.tipo
  if (e.produto) f.produto = e.produto
  return f
}

// ---- Lixeira ----
export interface EstadoLixeira { texto: string }
export const PADRAO_LIXEIRA: EstadoLixeira = { texto: '' }
export function filtroLixeira(e: EstadoLixeira): FiltroLixeira {
  return e.texto.trim() ? { texto: e.texto.trim() } : {}
}

// ---- Planos de saúde ----
export interface EstadoSaude {
  texto: string
  operadora: string
  tipo: TipoPlanoSaude | ''
  /** aniversário (reajuste): até 30 dias, 31 a 60, ou os dois (atalho do Início) */
  faixa: FaixaAniversario | 'ate60' | ''
  empresariais: boolean
  comVidas: boolean
  ordem: OrdemPlanosSaude
}
export const PADRAO_SAUDE: EstadoSaude = {
  texto: '', operadora: '', tipo: '', faixa: '', empresariais: false, comVidas: false, ordem: 'aniversario'
}

/** O que vai para o main. A ordem também vai (o main ordena), mas não conta como filtro ligado. */
export function filtroSaude(e: EstadoSaude): FiltroPlanosSaude {
  const f: FiltroPlanosSaude = {}
  if (e.texto.trim()) f.texto = e.texto.trim()
  if (e.operadora) f.operadora = e.operadora
  if (e.tipo) f.tipo = e.tipo
  if (e.faixa) f.faixa = e.faixa
  if (e.empresariais) f.empresariais = true
  if (e.comVidas) f.comVidas = true
  return f
}
