/** Selo discreto para lembrar de completar o cadastro de quem não tem telefone nem e-mail. */
export function SeloSemContato() {
  return (
    <span
      style={{
        display: 'inline-block', fontSize: 15, fontWeight: 600, padding: '2px 10px', borderRadius: 12,
        background: '#FCEFD3', color: '#7A4B00', border: '1px solid #A88E71', whiteSpace: 'nowrap'
      }}
    >
      sem contato
    </span>
  )
}
