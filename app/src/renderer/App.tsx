import { useEffect, useState } from 'react'
import logo from './assets/logo-branca.png'
import { BuscaRapida } from './componentes/BuscaRapida'
import { ITENS_MENU, Menu, type ItemMenu } from './componentes/Menu'
import {
  definirFiltros, PADRAO_CANCELAMENTOS, PADRAO_COTACOES, PADRAO_RENOVACOES, PADRAO_SAUDE, PADRAO_SINISTROS, PADRAO_CLIENTES
} from './filtros'
import type { IdSecaoAtencao } from '@/shared/tipos'
import { Cancelamentos } from './telas/Cancelamentos'
import { Clientes } from './telas/Clientes'
import { Configuracoes } from './telas/Configuracoes'
import { Cotacoes } from './telas/Cotacoes'
import { Importar } from './telas/Importar'
import { Inicio } from './telas/Inicio'
import { Lixeira } from './telas/Lixeira'
import { Login } from './telas/Login'
import { NovoOrcamento } from './telas/NovoOrcamento'
import { PlanosSaude } from './telas/PlanosSaude'
import { Relatorios } from './telas/Relatorios'
import { PrimeiroAcesso } from './telas/PrimeiroAcesso'
import { Renovacoes, type FiltroFaixa } from './telas/Renovacoes'
import { Sinistros } from './telas/Sinistros'

type Fase = 'carregando' | 'primeiro_acesso' | 'bloqueado' | 'aberto'

function Shell() {
  const [atual, setAtual] = useState<ItemMenu>('inicio')
  // clicar no menu reinicia a tela (ex.: sai da ficha e volta à lista)
  const [versao, setVersao] = useState(0)
  // pedido de navegação entre telas: ficha aberta a partir de Renovações, da busca rápida ou do Início
  const [clienteAberto, setClienteAberto] = useState<number | null>(null)
  // contrato a destacar na ficha (vindo de Planos de saúde)
  const [contratoAberto, setContratoAberto] = useState<number | null>(null)
  // atalho do Início "+ Registrar …": a tela abre com o painel de registro aberto
  const [registrar, setRegistrar] = useState(false)
  const ir = (item: ItemMenu, comRegistro = false) => { setRegistrar(comRegistro); setAtual(item); setVersao((v) => v + 1) }
  const abrirCliente = (id: number, contratoId: number | null = null) => { setClienteAberto(id); setContratoAberto(contratoId); ir('clientes') }
  /** Início → tela com o filtro pronto ("Ver todos"). O filtro é gravado por inteiro, sem sobras de buscas anteriores. */
  const verTodos = (secao: IdSecaoAtencao) => {
    setClienteAberto(null)
    if (secao === 'sinistros') { definirFiltros('sinistros', { ...PADRAO_SINISTROS, situacao: 'andamento' }); ir('sinistros') }
    else if (secao === 'cancelamentos') { definirFiltros('cancelamentos', { ...PADRAO_CANCELAMENTOS }); ir('cancelamentos') }
    else if (secao === 'vencidos') { definirFiltros('renovacoes', { ...PADRAO_RENOVACOES, faixa: 'vencido', situacao: 'sem_resposta' }); ir('renovacoes') }
    else if (secao === 'ate30') { definirFiltros('renovacoes', { ...PADRAO_RENOVACOES, faixa: 'ate30' }); ir('renovacoes') }
    else if (secao === 'de31a60') { definirFiltros('renovacoes', { ...PADRAO_RENOVACOES, faixa: 'de31a60' }); ir('renovacoes') }
    else if (secao === 'cotacoes') { definirFiltros('cotacoes', { ...PADRAO_COTACOES, retorno: 'pendente' }); ir('cotacoes') }
    else { definirFiltros('saude', { ...PADRAO_SAUDE, faixa: 'ate60' }); ir('saude') }
  }
  const abrirRenovacoes = (faixa: FiltroFaixa) => { definirFiltros('renovacoes', { ...PADRAO_RENOVACOES, faixa }); ir('renovacoes') }
  const titulo = atual === 'importar' ? 'Importar pastas antigas' : ITENS_MENU.find((i) => i.id === atual)!.rotulo
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100%', background: '#F6F4F0' }}>
      <aside
        style={{
          flex: '0 0 248px',
          background: '#004182',
          color: '#fff',
          boxSizing: 'border-box',
          padding: '28px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 28
        }}
      >
        <img src={logo} alt="Rassan Corretora de Seguros" style={{ width: 200, height: 'auto', margin: '0 8px' }} />
        <div style={{ height: 2, width: 56, background: '#A88E71', margin: '0 8px' }} />
        <Menu atual={atual} aoSelecionar={(i) => { setClienteAberto(null); setContratoAberto(null); ir(i) }} />
        <div style={{ marginTop: 'auto', padding: '0 8px', fontSize: 13, lineHeight: 1.5, color: '#C9D6E6' }}>
          Funciona sem internet.
          <br />
          Dados guardados só neste computador.
        </div>
      </aside>
      <main style={{ flex: '999 1 560px', minWidth: 0, padding: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
          <BuscaRapida
            aoAbrirCliente={abrirCliente}
            aoVerTodos={(texto) => { definirFiltros('clientes', { ...PADRAO_CLIENTES, texto }); setClienteAberto(null); setContratoAberto(null); ir('clientes') }}
          />
        </div>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 800, letterSpacing: '-0.02em', color: '#004182' }}>{titulo}</h1>
        <div key={`${atual}-${versao}`} style={{ marginTop: 20 }}>
          {atual === 'inicio' ? (
            <Inicio
              aoAbrirRenovacoes={abrirRenovacoes}
              aoAbrirCliente={abrirCliente}
              aoVerTodos={verTodos}
              aoAbrirCotacoes={() => ir('cotacoes')}
              aoAbrirConfiguracoes={() => ir('config')}
              aoNovoOrcamento={() => ir('novo')}
              aoRegistrar={(tela) => { setClienteAberto(null); ir(tela, true) }}
            />
          ) : atual === 'saude' ? (
            <PlanosSaude aoAbrirCliente={abrirCliente} />
          ) : atual === 'novo' ? (
            <NovoOrcamento aoAbrirCliente={abrirCliente} />
          ) : atual === 'renovacoes' ? (
            <Renovacoes aoAbrirCliente={abrirCliente} registrarAberto={registrar} />
          ) : atual === 'clientes' ? (
            <Clientes abrirId={clienteAberto} focoContratoId={contratoAberto} />
          ) : atual === 'cotacoes' ? (
            <Cotacoes registrarAberto={registrar} />
          ) : atual === 'sinistros' ? (
            <Sinistros aoAbrirCliente={abrirCliente} registrarAberto={registrar} />
          ) : atual === 'cancelamentos' ? (
            <Cancelamentos aoAbrirCliente={abrirCliente} registrarAberto={registrar} />
          ) : atual === 'relatorios' ? (
            <Relatorios />
          ) : atual === 'lixeira' ? (
            <Lixeira />
          ) : atual === 'importar' ? (
            <Importar />
          ) : (
            <Configuracoes aoAbrirLixeira={() => ir('lixeira')} aoAbrirImportar={() => ir('importar')} />
          )}
        </div>
      </main>
    </div>
  )
}

export function App() {
  const [fase, setFase] = useState<Fase>('carregando')

  useEffect(() => {
    let ativo = true
    window.api.estadoInicial().then((e) => ativo && setFase(e))
    return () => {
      ativo = false
    }
  }, [])

  if (fase === 'carregando') return null
  if (fase === 'primeiro_acesso') return <PrimeiroAcesso aoConcluir={() => setFase('aberto')} />
  if (fase === 'bloqueado') return <Login aoEntrar={() => setFase('aberto')} />
  return <Shell />
}
