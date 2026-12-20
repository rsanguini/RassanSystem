import { useEffect, useState, type CSSProperties } from 'react'
import { dataBR } from '@/shared/data'
import type { EstadoBackup, ItemBackup, ResultadoBackup } from '@/shared/api'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'
import { limparErro } from '../componentes/FormContrato'

/** AAAA-MM-DD-HHMM → dd/mm/aaaa HH:MM */
export function carimboBR(c: string): string {
  return `${dataBR(c.slice(0, 10))} ${c.slice(11, 13)}:${c.slice(13, 15)}`
}

export const ORIGEM_BACKUP: Record<ItemBackup['origem'], string> = {
  local: 'neste computador',
  externo: 'disco externo',
  antes: 'estado guardado antes de uma restauração'
}

const cartao: CSSProperties = {
  background: '#fff', border: '1px solid #E5DFD6', borderRadius: 14, padding: '20px 24px',
  display: 'flex', flexDirection: 'column', gap: 14, fontSize: 16
}
const linhaBotoes: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 12 }
const erroEstilo: CSSProperties = { margin: 0, color: '#A4261C', fontWeight: 600 }

const TEXTO_EXTERNO: Record<NonNullable<ResultadoBackup['externoMotivo']>, string> = {
  sem_disco: 'Disco externo: nenhum configurado.',
  desconectado: 'Disco externo: não encontrado. Conecte o disco e faça o backup de novo.',
  falhou: 'Disco externo: a cópia falhou. As cópias anteriores no disco continuam guardadas.'
}

function descreverResultado(r: ResultadoBackup): string[] {
  const linhas = [
    r.local ? 'Neste computador: feito e conferido.' : 'Neste computador: falhou. As cópias anteriores continuam guardadas.',
    r.externo ? 'Disco externo: copiado e conferido.' : TEXTO_EXTERNO[r.externoMotivo ?? 'falhou']
  ]
  return [...linhas, ...r.avisos.filter((a) => !a.startsWith('A cópia do banco neste computador'))]
}

export interface ConfiguracoesProps {
  aoAbrirLixeira?: () => void
  aoAbrirImportar?: () => void
}

export function Configuracoes({ aoAbrirLixeira, aoAbrirImportar }: ConfiguracoesProps) {
  const [estado, setEstado] = useState<EstadoBackup | null>(null)
  const [fazendo, setFazendo] = useState(false)
  const [resultado, setResultado] = useState<string[] | null>(null)
  const [erro, setErro] = useState('')
  const [lista, setLista] = useState<ItemBackup[] | null>(null)
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [restaurando, setRestaurando] = useState(false)

  const carregar = () =>
    window.api.obterEstadoBackup().then(setEstado).catch(() => setErro('Não foi possível ler a situação dos backups.'))

  useEffect(() => {
    void carregar()
  }, [])

  async function fazerBackup() {
    setFazendo(true)
    setErro('')
    setResultado(null)
    try {
      setResultado(descreverResultado(await window.api.fazerBackupAgora()))
      await carregar()
    } catch (e) {
      setErro(limparErro(e, 'O backup falhou.'))
    } finally {
      setFazendo(false)
    }
  }

  async function escolherDisco() {
    setErro('')
    try {
      const r = await window.api.escolherPastaExterna()
      if (r.ok) setEstado(r.estado)
      else if (r.motivo === 'pasta_invalida') {
        setErro('Essa pasta não pode ser usada. Escolha uma pasta no disco externo, fora de C:\\Rassan.')
      }
    } catch {
      setErro('Não foi possível escolher o disco externo.')
    }
  }

  async function removerDisco() {
    setErro('')
    try {
      setEstado(await window.api.removerPastaExterna())
    } catch {
      setErro('Não foi possível remover o disco externo.')
    }
  }

  async function abrirLista() {
    setErro('')
    try {
      setLista(await window.api.listarBackups())
      setEscolhido(null)
    } catch {
      setErro('Não foi possível listar os backups.')
    }
  }

  async function restaurar() {
    if (!escolhido) return
    setConfirmando(false)
    setRestaurando(true)
    setErro('')
    try {
      await window.api.restaurarBackup(escolhido) // se der certo, o programa reinicia
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível restaurar.'))
    } finally {
      setRestaurando(false)
    }
  }

  const itemEscolhido = lista?.find((i) => i.id === escolhido)
  const valor = (c: string | null | undefined) => (c ? carimboBR(c) : 'Nenhum ainda')

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 760 }}>
      {erro && <p role="alert" style={erroEstilo}>{erro}</p>}

      <div style={cartao}>
        <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Backup</h2>
        <p style={{ margin: 0, color: '#5B6672' }}>
          O backup é feito sozinho todo dia às 12h30 e ao fechar o programa.
        </p>
        {estado?.ultimaFalha && (
          <p style={{ margin: 0, color: '#A4261C', fontWeight: 600 }}>
            O último backup automático falhou ({carimboBR(estado.ultimaFalha.quando.replace('T', '-').replace(':', ''))}):{' '}
            {estado.ultimaFalha.mensagem}
          </p>
        )}
        <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '8px 16px' }}>
          <dt style={{ fontWeight: 600 }}>Último backup neste computador:</dt>
          <dd style={{ margin: 0 }}>{estado ? valor(estado.ultimoLocal) : '–'}</dd>
          <dt style={{ fontWeight: 600 }}>Último backup no disco externo:</dt>
          <dd style={{ margin: 0 }}>{estado ? valor(estado.ultimoExterno) : '–'}</dd>
          <dt style={{ fontWeight: 600 }}>Disco externo:</dt>
          <dd style={{ margin: 0, wordBreak: 'break-all' }}>
            {estado?.pastaExterna ? (
              <>
                <span>{estado.pastaExterna}</span>
                {!estado.externoConectado && <span style={{ display: 'block', color: '#A4261C' }}>Desconectado agora.</span>}
              </>
            ) : estado ? (
              'Nenhum disco externo configurado.'
            ) : (
              '–'
            )}
          </dd>
        </dl>
        <div style={linhaBotoes}>
          <Botao onClick={fazerBackup} disabled={fazendo || restaurando} aria-label={fazendo ? 'Fazendo backup…' : 'Fazer backup agora'}>
            {fazendo ? 'Fazendo backup…' : 'Fazer backup agora'}
          </Botao>
          <Botao variante="secundario" onClick={escolherDisco} disabled={fazendo || restaurando} aria-label="Escolher disco externo">
            Escolher disco externo
          </Botao>
          {estado?.pastaExterna && (
            <Botao variante="secundario" onClick={removerDisco} disabled={fazendo || restaurando} aria-label="Remover disco externo">
              Remover disco externo
            </Botao>
          )}
        </div>
        {resultado && (
          <div role="status" style={{ background: '#EEF3F9', borderRadius: 10, padding: '12px 16px', lineHeight: 1.5 }}>
            {resultado.map((l) => (
              <p key={l} style={{ margin: 0 }}>{l}</p>
            ))}
          </div>
        )}
      </div>

      <div style={cartao}>
        <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Restaurar</h2>
        <p style={{ margin: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <span>Apagou um cliente sem querer? Use a Lixeira.</span>
          {aoAbrirLixeira && (
            <Botao variante="secundario" onClick={aoAbrirLixeira} aria-label="Abrir a Lixeira">
              Abrir a Lixeira
            </Botao>
          )}
        </p>
        <p style={{ margin: 0, color: '#5B6672' }}>
          Restaurar troca todos os dados atuais pelos de um backup. Use só se os dados se perderam ou estragaram.
        </p>
        <div style={linhaBotoes}>
          <Botao variante="secundario" onClick={abrirLista} disabled={fazendo || restaurando} aria-label="Restaurar de um backup">
            Restaurar de um backup
          </Botao>
        </div>
        {lista && lista.length === 0 && <p style={{ margin: 0 }}>Nenhum backup encontrado.</p>}
        {lista && lista.length > 0 && (
          <>
            <div role="radiogroup" aria-label="Backups disponíveis" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {lista.map((i) => (
                <label key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="backup"
                    value={i.id}
                    checked={escolhido === i.id}
                    onChange={() => setEscolhido(i.id)}
                    style={{ width: 22, height: 22 }}
                  />
                  <span>
                    {carimboBR(i.carimbo)} — {ORIGEM_BACKUP[i.origem]}
                  </span>
                </label>
              ))}
            </div>
            <div style={linhaBotoes}>
              <Botao
                variante="perigo"
                disabled={!escolhido || restaurando || fazendo}
                onClick={() => setConfirmando(true)}
                aria-label="Restaurar o backup escolhido"
              >
                {restaurando ? 'Restaurando…' : 'Restaurar o backup escolhido'}
              </Botao>
            </div>
          </>
        )}
      </div>

      {aoAbrirImportar && (
        <div style={cartao}>
          <h2 style={{ margin: 0, fontSize: 22, color: '#004182' }}>Importar pastas antigas</h2>
          <p style={{ margin: 0 }}>
            Traz os PDFs das pastas antigas (Orçamentos e Boletos) para o sistema. Só copia: os originais não são mexidos.
            Faça isso só depois de testar o backup e a restauração.
          </p>
          <div style={linhaBotoes}>
            <Botao variante="secundario" onClick={aoAbrirImportar} aria-label="Importar pastas antigas">
              Importar pastas antigas
            </Botao>
          </div>
        </div>
      )}

      <Confirmar
        aberto={confirmando && !!itemEscolhido}
        titulo="Restaurar este backup?"
        mensagem={
          itemEscolhido
            ? `Os dados atuais serão trocados pelos do backup de ${carimboBR(itemEscolhido.carimbo)} (${ORIGEM_BACKUP[itemEscolhido.origem]}). ` +
              'O estado atual fica guardado antes em C:\\Rassan\\Backups\\antes-da-restauracao. ' +
              'Depois o programa vai fechar e abrir de novo.'
            : ''
        }
        rotuloConfirmar="Restaurar"
        aoConfirmar={restaurar}
        aoCancelar={() => setConfirmando(false)}
      />
    </section>
  )
}
