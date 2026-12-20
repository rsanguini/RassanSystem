// Campos por produto (spec "Campos por produto"). Só produto, seguradora e fim são obrigatórios no contrato;
// aqui só o aniversário do plano de saúde é exigido.
import type { Produto } from './tipos'

export interface CampoProduto {
  chave: string
  rotulo: string
  obrigatorio: boolean
  /** como a tela desenha o campo; padrão 'texto' */
  tipo?: 'texto' | 'data' | 'numero' | 'opcoes'
  opcoes?: { valor: string; rotulo: string }[]
}

const t = (chave: string, rotulo: string, extra: Partial<CampoProduto> = {}): CampoProduto =>
  ({ chave, rotulo, obrigatorio: false, ...extra })

export const TIPOS_PLANO_SAUDE = [
  { valor: 'individual', rotulo: 'Individual' },
  { valor: 'familiar', rotulo: 'Familiar' },
  { valor: 'empresarial', rotulo: 'Empresarial' }
]

export const CAMPOS_PRODUTO: Record<Produto, CampoProduto[]> = {
  automovel: [
    t('placa', 'Placa'), t('modelo', 'Modelo'), t('ano', 'Ano', { tipo: 'numero' }),
    t('tipo_protecao', 'Tipo de proteção')
  ],
  celular: [t('marca', 'Marca'), t('modelo', 'Modelo'), t('imei', 'IMEI')],
  residencial: [
    t('endereco', 'Endereço do imóvel'),
    t('tipo_imovel', 'Casa ou apartamento', {
      tipo: 'opcoes', opcoes: [{ valor: 'casa', rotulo: 'Casa' }, { valor: 'apartamento', rotulo: 'Apartamento' }]
    })
  ],
  vida: [t('beneficiarios_indicados', 'Beneficiários indicados'), t('capital_segurado', 'Capital segurado')],
  viagem: [
    t('destino', 'Destino'), t('data_ida', 'Data de ida', { tipo: 'data' }),
    t('data_volta', 'Data de volta', { tipo: 'data' }), t('viajantes', 'Viajantes')
  ],
  empresarial: [t('cnpj', 'CNPJ'), t('endereco', 'Endereço'), t('atividade', 'Atividade')],
  condominios: [t('nome', 'Nome'), t('endereco', 'Endereço'), t('sindico', 'Síndico responsável')],
  risco_engenharia: [t('obra', 'Obra'), t('local', 'Local'), t('prazo_obra', 'Prazo da obra')],
  convenios_saude: [
    t('operadora', 'Operadora'),
    t('tipo_plano', 'Tipo', { tipo: 'opcoes', opcoes: TIPOS_PLANO_SAUDE }),
    t('aniversario', 'Aniversário do contrato (reajuste)', { tipo: 'data', obrigatorio: true })
  ],
  servicos: [t('descricao', 'Descrição do serviço'), t('local', 'Local'), t('data', 'Data', { tipo: 'data' })]
}
