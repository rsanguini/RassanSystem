export type ItemMenu =
  | 'novo'
  | 'inicio'
  | 'saude'
  | 'clientes'
  | 'cotacoes'
  | 'renovacoes'
  | 'sinistros'
  | 'cancelamentos'
  | 'relatorios'
  | 'lixeira'
  | 'config'
  /** tela aberta por Configurações; não tem item próprio no menu (o menu mostra Configurações) */
  | 'importar'

export const ITENS_MENU: { id: Exclude<ItemMenu, 'importar'>; rotulo: string; icone: string }[] = [
  { id: 'novo', rotulo: 'Novo orçamento', icone: 'M12 5v14M5 12h14' },
  { id: 'inicio', rotulo: 'Início', icone: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z' },
  { id: 'saude', rotulo: 'Planos de saúde', icone: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8zM12 9v6M9 12h6' },
  { id: 'clientes', rotulo: 'Clientes', icone: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8' },
  { id: 'cotacoes', rotulo: 'Cotações', icone: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8' },
  { id: 'renovacoes', rotulo: 'Renovações', icone: 'M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5' },
  { id: 'sinistros', rotulo: 'Sinistros', icone: 'M12 2l9 4v6c0 5-3.5 8.5-9 10-5.5-1.5-9-5-9-10V6zM12 8v5M12 16.5v.01' },
  { id: 'cancelamentos', rotulo: 'Cancelamentos', icone: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM15 9l-6 6M9 9l6 6' },
  { id: 'relatorios', rotulo: 'Relatórios', icone: 'M4 20V10M10 20V4M16 20v-8M22 20H2' },
  { id: 'lixeira', rotulo: 'Lixeira', icone: 'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6' },
  { id: 'config', rotulo: 'Configurações', icone: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }
]

export interface MenuProps {
  atual: ItemMenu
  aoSelecionar: (item: ItemMenu) => void
}

export function Menu({ atual, aoSelecionar }: MenuProps) {
  return (
    <nav aria-label="Menu principal" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {ITENS_MENU.map((item) => {
        const ativo = item.id === atual || (item.id === 'config' && atual === 'importar')
        const destaque = item.id === 'novo'
        return (
          <button
            key={item.id}
            type="button"
            aria-current={ativo ? 'page' : undefined}
            onClick={() => aoSelecionar(item.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              height: 48,
              padding: '0 14px',
              border: 0,
              borderRadius: 10,
              fontSize: 16,
              fontWeight: destaque ? 800 : 600,
              textAlign: 'left',
              color: '#fff',
              cursor: 'pointer',
              background: ativo ? 'rgba(255,255,255,0.16)' : destaque ? 'rgba(255,255,255,0.08)' : 'transparent',
              boxShadow: ativo ? 'inset 4px 0 0 #A88E71' : destaque ? 'inset 0 0 0 1px #A88E71' : 'none'
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={item.icone} />
            </svg>
            <span>{item.rotulo}</span>
          </button>
        )
      })}
    </nav>
  )
}
