import { useId, useRef, useState } from 'react'
import { dataBR } from '@/shared/data'
import type { ContratoFicha, SugestaoCliente } from '@/shared/tipos'
import { Botao } from './Botao'
import { Confirmar } from './Confirmar'
import { limparErro } from './FormContrato'
import {
  avisoRegistro, campoRegistro, EscolherCliente, EscolherContrato, FaixaRegistro, nomeProduto, OpcoesComo, PainelRegistro, rotuloRegistro, type Faixa
} from './Registro'
import { useHoje } from '../useHoje'

type Como = 'cancelado' | 'pedido'

/**
 * Painel "Registrar cancelamento": cliente → seguro ativo → data, motivo e como está: já cancelado (pede confirmação) ou
 * pedido em andamento (esperando a seguradora; o contrato continua ativo até confirmar).
 */
export function RegistrarCancelamento({ aoRegistrar, aoFechar }: { aoRegistrar?: () => void; aoFechar?: () => void }) {
  const hoje = useHoje()
  const id = useId()
  const [cliente, setCliente] = useState<SugestaoCliente | null>(null)
  const [contrato, setContrato] = useState<ContratoFicha | null>(null)
  const [data, setData] = useState(hoje)
  const [motivo, setMotivo] = useState('')
  const [como, setComo] = useState<Como>('cancelado')
  const [erros, setErros] = useState<{ cliente?: string; contrato?: string; motivo?: string; data?: string }>({})
  const [faixa, setFaixa] = useState<Faixa | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const salvando = useRef(false)
  const refBusca = useRef<HTMLInputElement>(null)

  function conferir() {
    const e: typeof erros = {}
    if (!cliente) e.cliente = 'Escolha o cliente'
    else if (!contrato) e.contrato = 'Escolha o seguro'
    if (!data) e.data = 'Informe a data'
    else if (como === 'pedido' && data > hoje) e.data = 'A data do pedido não pode ser depois de hoje'
    if (!motivo.trim()) e.motivo = 'Informe o motivo'
    setErros(e)
    if (e.cliente) return refBusca.current?.focus()
    if (e.contrato) return
    if (e.data) return document.getElementById(`${id}-data`)?.focus()
    if (e.motivo) return document.getElementById(`${id}-motivo`)?.focus()
    if (como === 'cancelado') setConfirmar(true)
    else void enviar()
  }

  async function enviar() {
    if (salvando.current || !contrato) return
    salvando.current = true
    setConfirmar(false)
    setFaixa(null)
    try {
      const r = await window.api.registrarCancelamento({ contratoId: contrato.id, data, motivo: motivo.trim(), como }, hoje)
      setFaixa({
        tipo: 'sucesso',
        texto: `Registrado: ${r.clienteNome} · ${nomeProduto(contrato.produto)} · ${como === 'cancelado' ? `cancelado em ${dataBR(data)}` : 'pedido de cancelamento em andamento'}`
      })
      setCliente(null); setContrato(null); setData(hoje); setMotivo(''); setComo('cancelado'); setErros({})
      aoRegistrar?.()
      setTimeout(() => refBusca.current?.focus(), 0)
    } catch (err) {
      setFaixa({ tipo: 'erro', texto: limparErro(err, 'Não foi possível registrar o cancelamento.') })
    } finally {
      salvando.current = false
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <FaixaRegistro faixa={faixa} />
      <PainelRegistro titulo="Registrar cancelamento" dica="Já cancelou? Registre. Pediu e está esperando a seguradora? Deixe o pedido em andamento. Ctrl+Enter salva." aoFechar={aoFechar} aoSalvar={conferir}>
        <EscolherCliente escolhido={cliente} aoEscolher={(c) => { setCliente(c); setContrato(null); setErros({}) }} erro={erros.cliente} entradaRef={refBusca} />
        {cliente && (
          <EscolherContrato
            clienteId={cliente.id} hoje={hoje} escolhido={contrato} aoEscolher={(c) => { setContrato(c); setErros((x) => ({ ...x, contrato: undefined })) }}
            serve={(c) => c.situacao === 'ativo'} erro={erros.contrato} vazio="Este cliente não tem seguro ativo para cancelar."
          />
        )}
        <OpcoesComo<Como> valor={como} aoMudar={setComo} opcoes={[{ valor: 'cancelado', rotulo: 'Já cancelado' }, { valor: 'pedido', rotulo: 'Pedido em andamento' }]} />
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={rotuloRegistro}>
              {como === 'cancelado' ? 'Data do cancelamento' : 'Data do pedido'}
              <input id={`${id}-data`} type="date" value={data} aria-invalid={Boolean(erros.data)} onChange={(e) => { setData(e.target.value); setErros((x) => ({ ...x, data: undefined })) }} style={campoRegistro} />
            </label>
            {erros.data && <span style={avisoRegistro}>{erros.data}</span>}
          </div>
          <div style={{ flex: '2 1 260px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={rotuloRegistro}>
              Motivo
              <input id={`${id}-motivo`} value={motivo} aria-invalid={Boolean(erros.motivo)} placeholder="Ex.: vendeu o carro" onChange={(e) => { setMotivo(e.target.value); setErros((x) => ({ ...x, motivo: undefined })) }} style={campoRegistro} />
            </label>
            {erros.motivo && <span style={avisoRegistro}>{erros.motivo}</span>}
          </div>
        </div>
        <Botao type="submit" style={{ minHeight: 48, width: '100%' }}>Registrar cancelamento</Botao>
      </PainelRegistro>
      {confirmar && contrato && (
        <Confirmar
          aberto
          titulo="Cancelar este contrato?"
          mensagem={`${cliente?.nome ?? ''} · ${nomeProduto(contrato.produto)} · ${contrato.seguradora}: fica como cancelado em ${dataBR(data)}. O contrato não é apagado e pode ser reativado.`}
          rotuloConfirmar="Sim, cancelar contrato"
          aoConfirmar={() => void enviar()}
          aoCancelar={() => setConfirmar(false)}
        />
      )}
    </div>
  )
}
