// Relatório mensal: tipos compartilhados (main monta, renderer mostra) e contas de mês sem Date local (nada de fuso).
import { dataBR } from './data'
import type { Produto } from './tipos'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** true para AAAA-MM com mês de 01 a 12. */
export const mesValido = (m: unknown): m is string => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)

/** AAAA-MM → "dezembro de 2026" (só texto, sem Date: nada de fuso) */
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`

/** soma meses a AAAA-MM, cruzando o ano */
export function somarMes(mes: string, delta: number): string {
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + delta
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Último dia do mês AAAA-MM como AAAA-MM-DD (fevereiro bissexto incluso). */
export function ultimoDiaDoMes(mes: string): string {
  const dias = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()
  return `${mes}-${String(dias).padStart(2, '0')}`
}

export type TipoEventoRelatorio =
  | 'cotacao_criada' | 'cotacao_andamento' | 'cotacao_fechada' | 'cotacao_perdida'
  | 'contrato_novo' | 'renovacao_andamento' | 'renovacao_concluida' | 'nao_renovou'
  | 'cancelamento_solicitado' | 'cancelamento_desistido' | 'cancelamento_confirmado' | 'contrato_reativado'
  | 'sinistro_aberto' | 'sinistro_situacao' | 'sinistro_encerrado'
  | 'pdf' | 'saude_entrada' | 'saude_saida'

/** Uma linha de "O que foi feito". `data` é AAAA-MM-DD, dentro do período. */
export interface EventoRelatorio {
  data: string
  tipo: TipoEventoRelatorio
  texto: string
}

/**
 * Um bloco por cliente + seguro. 'seguro' = contrato (e as renovações dele); 'cotacao' = cotações ainda sem contrato
 * (em aberto ou perdidas), uma por cliente + produto; 'cliente' = PDFs do cliente que não são de nenhum seguro.
 */
export interface BlocoRelatorio {
  chave: string
  tipo: 'seguro' | 'cotacao' | 'cliente'
  clienteId: number
  clienteNome: string
  /** CPF/CNPJ já formatado, ou '' */
  documento: string
  /** telefone e e-mail separados por " · ", ou '' */
  contato: string
  produto: Produto | null
  produtoRotulo: string
  /** placa, operadora, modelo… (já em texto), ou '' */
  detalhe: string
  seguradora: string
  /** vigência do contrato em vigor no fim do período; null em bloco sem contrato */
  vigencia: { inicio: string | null; fim: string } | null
  premio: number | null
  numeroApolice: string
  /** texto curto da situação atual (cancelado em…, cotação em aberto, perdida: motivo…) */
  situacao: string
  eventos: EventoRelatorio[]
}

export interface TotaisRelatorio {
  /** cotações criadas no período */
  cotacoesAbertas: number
  cotacoesFechadas: number
  cotacoesPerdidas: number
  /** contratos cadastrados no período que não são renovação */
  contratosNovos: number
  /** renovações concluídas (nova vigência cadastrada) */
  renovacoes: number
  renovacoesEmAndamento: number
  naoRenovou: number
  /** cancelamentos confirmados (contrato cancelado com data no período) */
  cancelamentos: number
  pedidosCancelamento: number
  sinistrosAbertos: number
  sinistrosEncerrados: number
  pdfsAnexados: number
  saude: { entradas: number; saidas: number; vidasAtivas: number }
}

export interface RelatorioMensal {
  mes: string
  /** "dezembro de 2026" */
  nomeMes: string
  /** inicio e fim do período coberto; parcial quando o mês ainda não terminou (fim = hoje) */
  periodo: { inicio: string; fim: string; parcial: boolean }
  totais: TotaisRelatorio
  blocos: BlocoRelatorio[]
  /** nenhuma atividade no período */
  vazio: boolean
}

/** Um relatório já gerado na pasta Relatórios. O renderer só vê o nome (nunca o caminho). */
export interface ItemRelatorioGerado {
  nome: string
  mes: string
  /** AAAA-MM-DDTHH:MM (hora local de geração) */
  geradoEm: string
}

export interface ResultadoGerarRelatorio {
  nome: string
  mes: string
  parcial: boolean
}


/** "01/12/2026 a 21/12/2026" (o texto "parcial" quem acrescenta é a tela). */
export const textoPeriodo = (p: { inicio: string; fim: string }) => `${dataBR(p.inicio)} a ${dataBR(p.fim)}`

/** Cartões do resumo, agrupados; usados na tela e no PDF para os dois mostrarem exatamente os mesmos números. */
export function cartoesTotais(t: TotaisRelatorio): { grupo: string; itens: { rotulo: string; valor: number }[] }[] {
  return [
    { grupo: 'Cotações', itens: [
      { rotulo: 'Abertas no mês', valor: t.cotacoesAbertas }, { rotulo: 'Fechadas', valor: t.cotacoesFechadas }, { rotulo: 'Perdidas', valor: t.cotacoesPerdidas }
    ] },
    { grupo: 'Seguros', itens: [
      { rotulo: 'Contratos novos', valor: t.contratosNovos }, { rotulo: 'Renovações concluídas', valor: t.renovacoes },
      { rotulo: 'Renovações em andamento', valor: t.renovacoesEmAndamento }, { rotulo: 'Não renovou', valor: t.naoRenovou },
      { rotulo: 'Cancelamentos', valor: t.cancelamentos }, { rotulo: 'Pedidos de cancelamento', valor: t.pedidosCancelamento }
    ] },
    { grupo: 'Sinistros e documentos', itens: [
      { rotulo: 'Sinistros abertos', valor: t.sinistrosAbertos }, { rotulo: 'Sinistros encerrados', valor: t.sinistrosEncerrados },
      { rotulo: 'PDFs anexados', valor: t.pdfsAnexados }
    ] },
    { grupo: 'Planos de saúde', itens: [
      { rotulo: 'Entradas de vidas', valor: t.saude.entradas }, { rotulo: 'Saídas de vidas', valor: t.saude.saidas },
      { rotulo: 'Vidas ativas no fim do período', valor: t.saude.vidasAtivas }
    ] }
  ]
}
