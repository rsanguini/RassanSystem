# Uso rápido: registrar o que já aconteceu (ou o que está em aberto)

Cotação, renovação, sinistro e cancelamento se registram do mesmo jeito, direto na tela de cada um (sem abrir a ficha
do cliente): botão **+ Registrar …** no topo da tela, ou os atalhos do **Início**
(**+ Novo orçamento**, **+ Registrar renovação**, **+ Registrar sinistro**, **+ Registrar cancelamento**).

Em todos:

- **Cliente:** digite o nome; aparece a lista. **Setas + Enter** escolhem (a primeira já vem marcada), ou clique.
  Clientes da Lixeira não aparecem.
- **Seguro:** aparecem os seguros do cliente. Se só há um seguro ativo, ele **já vem marcado**.
- **Como está:** se **já foi feito**, registre como feito. Se **ainda está esperando** (cliente, seguradora),
  deixe **em aberto / em andamento** e conclua depois na própria tela.
- **Ctrl+Enter** salva de qualquer campo. Depois de salvar aparece a faixa verde **"Registrado: …"** e o formulário volta
  limpo, com o cursor no cliente, pronto para o próximo.
- PDFs são **copiados** para a pasta do cliente (`C:\Rassan\Clientes\<cliente>\…`); o original não é movido nem alterado.
  Se um PDF falhar, o registro fica salvo e uma faixa vermelha diz qual arquivo e por quê (anexe de novo depois).
- Nada é apagado: perder, cancelar ou desistir fica no histórico.

## Cotação (tela **Novo orçamento** ou **Cotações → + Registrar cotação**)

A cotação é feita no Agger e já vai para o cliente; aqui você registra e acompanha a resposta.

1. **Cliente novo** (padrão): nome e, se quiser, **contato** (telefone ou e-mail). Se o nome já existir, a tela pergunta
   se é o mesmo cliente (**Usar o existente**) ou outro (**Criar outro com o mesmo nome**).
   **Cliente já cadastrado**: busque pelo nome; o produto do cliente já vem escolhido.
2. **Produto**, seguradora (opcional) e como chegou.
3. **Como está:**
   - **Em aberto** (padrão): esperando a resposta. Data de **retorno** já vem para daqui a 3 dias (pode mudar).
     PDF é opcional.
   - **Já fechada**: preencha o contrato (seguradora, início e fim da vigência; prêmio opcional) e **anexe o PDF**
     (obrigatório). O contrato é criado na ficha do cliente e o PDF fica na pasta **Cotações** do cliente, ligado ao contrato.
   - **Perdida**: escreva o motivo; o sistema pede confirmação.

No quadro de **Cotações** há três colunas: **Em aberto** (com a data de retorno e o aviso **Atrasada**), **Fechadas** e
**Perdidas**. Em cada cotação em aberto:

- **Fechou** → pede os dados do contrato e o PDF (se a cotação ainda não tem PDF) e cria o contrato;
- **Perdeu** → pede o motivo e confirmação.

As cotações em aberto com retorno hoje ou atrasado aparecem no Início em **"Cotações para retornar"**.

## Renovação (tela **Renovações → + Registrar renovação**)

- **Já renovada**: a nova vigência já vem preenchida (início = fim da atual, fim = um ano depois, mesma seguradora);
  prêmio e PDF da apólice são opcionais. A vigência anterior fica no histórico como "Renovado".
- **Em andamento**: escolha **Aguardando cliente** ou **Em negociação**, escreva uma anotação curta (opcional) e a data
  para retornar. A renovação aparece na lista com a data (em vermelho se atrasada) e o botão **Concluir**
  (**Renovou** com a nova vigência, ou **Não renovou**, com confirmação).

## Sinistro (tela **Sinistros → + Registrar sinistro**)

Cliente, seguro, **tipo** (Colisão, Roubo… ou escreva), **data da ocorrência** e como está:
**Aberto**, **Em análise** ou **Já encerrado** (escolha **Pago**, **Negado** ou **Encerrado**). Descrição e PDFs opcionais.
Os abertos e em análise ficam na lista "Em andamento" com os botões de situação de sempre.

## Cancelamento (tela **Cancelamentos → + Registrar cancelamento**)

Cliente, seguro ativo, data e **motivo**, e como está:

- **Já cancelado**: o sistema pede confirmação e o contrato fica cancelado (pode ser reativado depois).
- **Pedido em andamento**: o pedido foi feito e você espera a seguradora confirmar. O contrato **continua ativo**,
  ganha o selo **"Cancelamento solicitado"** na ficha e aparece no Início em **"Pedidos de cancelamento em andamento"**.

A tela Cancelamentos mostra primeiro os **Pedidos em andamento**, cada um com:

- **Confirmar cancelamento** → data (hoje, pode mudar) e o motivo do pedido já preenchido; pede confirmação;
- **Desistir do pedido** → pede confirmação; o seguro continua ativo.

Depois vem **Cancelados** (cancelados e "não renovou"), como antes.

## "Sem contato"

Cliente novo sem telefone nem e-mail ganha o selo **sem contato** na lista de Clientes e na ficha, só para lembrar de
completar quando der. Quando preenchidos, telefone e e-mail são conferidos (DDD + número, e-mail com @).
