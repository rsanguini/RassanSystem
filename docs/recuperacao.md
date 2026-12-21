# Como recuperar os dados (computador novo, banco perdido ou estragado)

**Computador novo (ou pasta Dados perdida):** instale o programa e, antes de abrir, copie do disco externo
para `C:\Rassan\Backups` os arquivos de backup do mesmo horário (`rassan-AAAA-MM-DD-HHMM.db` **e**
`chaves-AAAA-MM-DD-HHMM.json`). Copie também a pasta `Clientes` do backup para `C:\Rassan\Clientes`.
Abra o programa e, na tela **Primeiro acesso**, **não crie senha nova**: clique **Já tenho backup
(computador novo)**, escolha o backup e digite a senha que valia no dia dele (ou o código de recuperação).
Se uma senha nova já foi criada por engano, use **Restaurar de um backup** na tela de entrada com a senha
antiga: o programa usa as chaves do próprio backup (as chaves do acesso novo ficam guardadas em
`C:\Rassan\Backups\antes-da-restauracao-…`).

**No mesmo computador**, se os dados não abrem, use primeiro o botão **Restaurar de um backup** na tela
de entrada do programa (pede a senha ou o código de recuperação). Os passos manuais abaixo são para
quando esses botões não resolverem.

Você precisa de **duas coisas**:

1. Uma pasta de backup: `C:\Rassan\Backups` (se o computador ainda funciona) ou a pasta escolhida
   no disco externo. Nela ficam arquivos como:
   - `rassan-2026-12-20-1230.db` — os dados (criptografados), um por backup;
   - `chaves-2026-12-20-1230.json` — as chaves, com o mesmo horário no nome;
   - pasta `Clientes` — cópia dos PDFs.
2. A **senha** do programa **ou** o **código de recuperação** impresso no primeiro uso.

Sem a senha e sem o código, os dados não podem ser abertos por ninguém (é assim que eles ficam protegidos).

## Passo a passo

1. Instale o programa, mas **não abra ainda** (se abrir e ele pedir para criar uma senha, feche sem criar).
2. Crie as pastas `C:\Rassan\Dados` e `C:\Rassan\Clientes`, se não existirem.
3. Na pasta de backup, escolha o horário mais recente. Copie:
   - `chaves-AAAA-MM-DD-HHMM.json` para `C:\Rassan\Dados\` e renomeie a cópia para **`chaves.json`**;
   - `rassan-AAAA-MM-DD-HHMM.db` (o do **mesmo horário**) para `C:\Rassan\Dados\` e renomeie para **`rassan.db`**.
   Copie, não mova: os originais continuam no backup.
4. Copie o conteúdo da pasta `Clientes` do backup para `C:\Rassan\Clientes`.
5. Abra o programa e entre com a senha. Se não lembrar a senha, clique **Esqueci a senha** e use o
   código de recuperação para criar uma nova.
6. Confira alguns clientes e abra alguns PDFs. Faça um backup em Configurações e, se for o caso,
   escolha o disco externo de novo.

## Se der errado

- "Senha incorreta": cada `chaves-*.json` abre com a senha que valia **no dia daquele backup**. Se a senha
  foi trocada depois, use a senha antiga ou o código de recuperação (que nunca muda).
- "Não foi possível abrir os dados": o `rassan.db` copiado pode estar estragado. Repita o passo 3
  com o backup do horário anterior (os mais antigos continuam guardados: últimos 7 dias, um por
  semana nos últimos 2 meses e um por mês antes disso).
- No mesmo computador, o `chaves.json` que já está em `C:\Rassan\Dados` também serve para qualquer
  backup (a chave dos dados nunca muda); nesse caso basta trocar o `rassan.db`. Antes, mova o
  `rassan.db` atual para outra pasta em vez de apagá-lo.

## Cópia antes de atualizar os dados (versão nova do programa)

Quando uma versão nova do programa precisa mudar a estrutura do banco, ela primeiro grava e confere uma cópia em
`C:\Rassan\Backups\antes-da-migracao-vDE-para-vPARA-AAAA-MM-DD-HHMM\` (`rassan.db` criptografado + `chaves.json`).
Se essa cópia falhar (disco cheio, pasta sem permissão), o programa **não** atualiza e não entra: aparece o aviso
"Nada foi alterado". Essas pastas não são apagadas automaticamente e não aparecem na lista de restauração; para voltar
a uma delas, copie o `rassan.db` de dentro dela para `C:\Rassan\Dados\` com o programa fechado (abrir com a versão nova
atualiza de novo, com nova cópia antes).
