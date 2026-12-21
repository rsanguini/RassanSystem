import { useEffect, useState } from 'react'
import logo from './assets/logo-branca.png'
import { ITENS_MENU, Menu, type ItemMenu } from './componentes/Menu'
import { Cancelamentos } from './telas/Cancelamentos'
import { Clientes } from './telas/Clientes'
import { Configuracoes } from './telas/Configuracoes'
import { Cotacoes } from './telas/Cotacoes'
import { Importar } from './telas/Importar'
import { Inicio } from './telas/Inicio'
import { Lixeira } from './telas/Lixeira'
import { Login } from './telas/Login'
import { NovoOrcamento } from './telas/NovoOrcamento'
import { PrimeiroAcesso } from './telas/PrimeiroAcesso'
import { Renovacoes, type FiltroFaixa } from './telas/Renovacoes'
import { Sinistros } from './telas/Sinistros'

type Fase = 'carregando' | 'primeiro_acesso' | 'bloqueado' | 'aberto'

function Shell() {
  const [atual, setAtual] = useState<ItemMenu>('inicio')
  // clicar no menu reinicia a tela (ex.: sai da ficha e volta à lista)
  const [versao, setVersao] = useState(0)
  // pequenos pedidos de navegação entre telas: filtro vindo do Início e ficha aberta a partir de Renovações
  const [faixa, setFaixa] = useState<FiltroFaixa>('todas')
  const [clienteAberto, setClienteAberto] = useState<number | null>(null)
  const ir = (item: ItemMenu) => { setAtual(item); setVersao((v) => v + 1) }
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
        <Menu atual={atual} aoSelecionar={(i) => { setFaixa('todas'); setClienteAberto(null); ir(i) }} />
        <div style={{ marginTop: 'auto', padding: '0 8px', fontSize: 13, lineHeight: 1.5, color: '#C9D6E6' }}>
          Funciona sem internet.
          <br />
          Dados guardados só neste computador.
        </div>
      </aside>
      <main style={{ flex: '999 1 560px', minWidth: 0, padding: 32 }}>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 800, letterSpacing: '-0.02em', color: '#004182' }}>{titulo}</h1>
        <div key={`${atual}-${versao}`} style={{ marginTop: 20 }}>
          {atual === 'inicio' ? (
            <Inicio
              aoAbrirRenovacoes={(f) => { setFaixa(f); ir('renovacoes') }}
              aoAbrirCotacoes={() => ir('cotacoes')}
              aoAbrirConfiguracoes={() => ir('config')}
              aoNovoOrcamento={() => ir('novo')}
            />
          ) : atual === 'novo' ? (
            <NovoOrcamento aoAbrirCliente={(id) => { setClienteAberto(id); ir('clientes') }} />
          ) : atual === 'renovacoes' ? (
            <Renovacoes
              faixaInicial={faixa}
              aoAbrirCliente={(id) => { setClienteAberto(id); ir('clientes') }}
            />
          ) : atual === 'clientes' ? (
            <Clientes abrirId={clienteAberto} />
          ) : atual === 'cotacoes' ? (
            <Cotacoes />
          ) : atual === 'sinistros' ? (
            <Sinistros aoAbrirCliente={(id) => { setClienteAberto(id); ir('clientes') }} />
          ) : atual === 'cancelamentos' ? (
            <Cancelamentos aoAbrirCliente={(id) => { setClienteAberto(id); ir('clientes') }} />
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
