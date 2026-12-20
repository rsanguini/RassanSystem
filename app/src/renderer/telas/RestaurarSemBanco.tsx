import { useEffect, useState } from 'react'
import type { ItemBackup, ListaSemBanco } from '@/shared/api'
import { Botao } from '../componentes/Botao'
import { Confirmar } from '../componentes/Confirmar'
import { limparErro } from '../componentes/FormContrato'
import { carimboBR, ORIGEM_BACKUP } from './Configuracoes'
import { EstruturaAcesso, estiloCampo, estiloErro, estiloRotulo, estiloTexto, estiloTitulo } from './EstruturaAcesso'

const MOTIVOS: Record<string, string> = {
  senha_incorreta: 'Senha incorreta.',
  codigo_incorreto: 'Código de recuperação incorreto.',
  sem_chaves: 'Este backup não tem a cópia do arquivo de chaves. Escolha outro backup.',
  chaves_invalidas: 'A cópia do arquivo de chaves deste backup está estragada. Escolha outro backup.'
}

/**
 * Restaurar um backup na tela de entrada, quando o banco está faltando ou estragado (sem entrar no programa).
 * O renderer manda só o id do backup e a senha/código; o main desbloqueia a chave e restaura.
 */
export function RestaurarSemBanco({ aoVoltar, computadorNovo = false }: { aoVoltar: () => void; computadorNovo?: boolean }) {
  const [lista, setLista] = useState<ListaSemBanco | null>(null)
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [usarCodigo, setUsarCodigo] = useState(false)
  const [segredo, setSegredo] = useState('')
  const [erro, setErro] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [feito, setFeito] = useState(false)

  useEffect(() => {
    window.api
      .listarBackupsSemBanco()
      .then(setLista)
      .catch((e) => setErro(limparErro(e, 'Não foi possível listar os backups.')))
  }, [])

  const item: ItemBackup | undefined = lista?.itens.find((i) => i.id === escolhido)

  async function restaurar() {
    if (!escolhido) return
    setConfirmando(false)
    setEnviando(true)
    setErro('')
    try {
      const r = await window.api.restaurarSemBanco(escolhido, { tipo: usarCodigo ? 'codigo' : 'senha', valor: segredo })
      if (r.ok) setFeito(true)
      else setErro(MOTIVOS[r.motivo] ?? 'Não foi possível restaurar.')
    } catch (e) {
      setErro(limparErro(e, 'Não foi possível restaurar.'))
    } finally {
      setEnviando(false)
    }
  }

  const rotuloSegredo = usarCodigo ? 'Código de recuperação' : 'Senha'
  return (
    <EstruturaAcesso>
      <h2 style={estiloTitulo}>Restaurar de um backup</h2>
      {feito ? (
        <p role="status" style={estiloTexto}>Backup restaurado. O programa vai abrir de novo.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {computadorNovo ? (
            <p style={estiloTexto}>
              Use num computador novo ou quando a pasta de dados se perdeu. A tela lista os backups encontrados em
              C:\Rassan\Backups. Se o backup está no disco externo, copie antes os arquivos do mesmo horário
              (rassan-….db e chaves-….json) para C:\Rassan\Backups. Digite a senha que valia no dia do backup ou o
              código de recuperação.
            </p>
          ) : (
            <p style={estiloTexto}>
              Use quando os dados não abrem. A tela lista os backups encontrados em C:\Rassan\Backups e no disco
              externo escolhido. Os dados atuais (mesmo estragados) ficam guardados antes, em
              C:\Rassan\Backups\antes-da-restauracao.
            </p>
          )}
          {lista && !lista.temChaves && !computadorNovo && (
            <p style={{ ...estiloTexto, color: '#1B2733' }}>
              O arquivo de chaves deste computador está faltando ou estragado. Só aparecem os backups que têm a cópia
              das chaves (chaves-….json); digite a senha que valia no dia do backup ou o código de recuperação. Se nenhum
              aparecer, siga os passos manuais de docs/recuperacao.md.
            </p>
          )}
          {lista && lista.itens.length === 0 && <p style={estiloTexto}>Nenhum backup encontrado.</p>}
          {lista && lista.itens.length > 0 && (
            <div role="radiogroup" aria-label="Backups disponíveis" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {lista.itens.map((i) => (
                <label key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, cursor: 'pointer', fontSize: 16 }}>
                  <input
                    type="radio"
                    name="backup-sem-banco"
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
          )}
          <label style={estiloRotulo}>
            {rotuloSegredo}
            <input
              type={usarCodigo ? 'text' : 'password'}
              value={segredo}
              onChange={(e) => setSegredo(e.target.value)}
              autoComplete="off"
              style={estiloCampo}
            />
          </label>
          <Botao
            variante="secundario"
            onClick={() => {
              setUsarCodigo((v) => !v)
              setSegredo('')
            }}
          >
            {usarCodigo ? 'Usar a senha' : 'Usar o código de recuperação'}
          </Botao>
          {erro && <p role="alert" style={estiloErro}>{erro}</p>}
          <Botao
            variante="perigo"
            disabled={!escolhido || !segredo || enviando}
            onClick={() => setConfirmando(true)}
            style={{ height: 50 }}
          >
            {enviando ? 'Restaurando…' : 'Restaurar o backup escolhido'}
          </Botao>
          <Botao variante="secundario" onClick={aoVoltar} disabled={enviando}>
            Voltar
          </Botao>
        </div>
      )}
      <Confirmar
        aberto={confirmando && !!item}
        titulo="Restaurar este backup?"
        mensagem={
          item
            ? `Os dados deste computador serão trocados pelos do backup de ${carimboBR(item.carimbo)} (${ORIGEM_BACKUP[item.origem]}). ` +
              'O que existe hoje fica guardado antes. Depois o programa vai fechar e abrir de novo.'
            : ''
        }
        rotuloConfirmar="Restaurar"
        aoConfirmar={restaurar}
        aoCancelar={() => setConfirmando(false)}
      />
    </EstruturaAcesso>
  )
}
