# Verificação do backup e da restauração (no Windows)

**Faça esta lista antes de colocar qualquer dado real no programa.** Use só dados de exemplo
(clientes inventados e PDFs quaisquer). Os testes automáticos simulam estes passos, mas só a
conferência no computador de verdade, com o disco externo de verdade, libera o uso.

Anote a data e marque cada item. Se algum item falhar, pare e avise o desenvolvedor; não apague nada.

## Preparação

- [ ] Instale o programa e crie a senha. **Imprima ou anote o código de recuperação** e guarde.
- [ ] Cadastre 3 clientes de exemplo (um com acento, por exemplo "João Conceição").
- [ ] Anexe pelo menos 2 PDFs (um em cada cliente).
- [ ] Conecte o disco externo (pen drive ou HD). Em **Configurações → Escolher disco externo**,
      escolha uma pasta nele (por exemplo `E:\Backup Rassan`).

## 1. Backup

- [ ] Em Configurações, clique **Fazer backup agora**. Deve aparecer
      "Neste computador: feito e conferido." e "Disco externo: copiado e conferido."
- [ ] Abra `C:\Rassan\Backups`: tem um `rassan-AAAA-MM-DD-HHMM.db`, um `chaves-AAAA-MM-DD-HHMM.json`
      e a pasta `Clientes` com os PDFs.
- [ ] Abra a pasta do disco externo: os mesmos arquivos e a pasta `Clientes`.
- [ ] Em Configurações, "Último backup neste computador" e "no disco externo" mostram a hora de agora.

## 2. Apagar o banco e restaurar

- [ ] Feche o programa (ele faz mais um backup ao fechar; espere fechar).
- [ ] Em `C:\Rassan\Dados`, **mova** o arquivo `rassan.db` para a Área de Trabalho (não apague).
- [ ] Abra o programa e digite a senha. Deve aparecer a mensagem
      "Não foi possível abrir os dados. Restaure um backup em Configurações."
      Nesta versão, com o banco faltando ou estragado o programa **não** chega em Configurações:
      a recuperação nesse caso é pelos passos manuais de `docs/recuperacao.md` (copiar o
      `rassan-*.db` mais recente para `C:\Rassan\Dados\rassan.db`). Faça esses passos agora e confira
      que os clientes voltam; depois continue abaixo para testar o botão Restaurar.
- [ ] Devolva o `rassan.db` para `C:\Rassan\Dados`, entre, cadastre um 4º cliente "Teste depois do backup".
- [ ] Em Configurações → **Restaurar de um backup**, escolha o backup do passo 1 e confirme.
- [ ] O programa fecha e abre sozinho. Entre com a senha.
- [ ] Os 3 clientes estão lá; o 4º ("Teste depois do backup") **não** está.
- [ ] Abra os PDFs de cada cliente: abrem normalmente.
- [ ] Em `C:\Rassan\Backups` existe a pasta `antes-da-restauracao-AAAA-MM-DD-HHMM` com `rassan.db`
      e `chaves.json` (é o estado de antes, com o 4º cliente).

## 3. Tirar o disco externo no meio

- [ ] Copie uns 50 PDFs grandes para um cliente de exemplo (para a cópia demorar alguns segundos).
- [ ] Anote o tamanho e a data dos arquivos `rassan-*.db` que já estão no disco externo.
- [ ] Clique **Fazer backup agora** e **tire o disco** enquanto aparece "Fazendo backup…".
- [ ] O programa não trava nem fecha. O resultado diz "Neste computador: feito e conferido."
      e "Disco externo: não copiado".
- [ ] Reconecte o disco. Os `rassan-*.db` antigos estão com o mesmo tamanho e data. Não há arquivos
      terminados em `.tmp` (se houver, avise; eles nunca substituem uma cópia boa).
- [ ] Clique **Fazer backup agora** de novo: agora o externo copia.
- [ ] Repita uma vez fechando o programa pelo Gerenciador de Tarefas durante o backup: ao abrir de novo,
      os backups antigos continuam abrindo (restaure um para conferir).

## 4. Aviso no Início

- [ ] Em Configurações, remova o disco externo: o Início mostra "Nenhum disco externo configurado".
- [ ] Escolha o disco de novo e não faça backup: o Início avisa que o disco "ainda não recebeu nenhuma cópia".

## 5. Computador novo (ou reinstalação)

- [ ] Em outro computador (ou outro usuário do Windows), siga `docs/recuperacao.md` usando só a
      pasta do disco externo e a senha. Os clientes e PDFs aparecem.
- [ ] Repita usando o **código de recuperação** no lugar da senha ("Esqueci a senha").

## Resultado

- Data: ____/____/______   Quem conferiu: __________________
- [ ] Tudo OK: dados reais podem entrar (e só então a importação das pastas antigas pode rodar).
