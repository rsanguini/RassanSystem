# Uso rápido: Novo orçamento

Para quando chega um pedido de cotação e você só quer guardar o PDF e seguir para o próximo cliente.
É o mesmo que fazer à mão (criar a pasta com o nome do cliente e colocar o arquivo), mas já fica
registrado no sistema, com lembrete de retorno.

## Passo a passo

1. Clique em **Novo orçamento** (primeiro item do menu, ou o botão no Início). O cursor já fica no nome.
2. Digite o **nome do cliente**. Se ele já existe, aparece uma lista: clique no nome (ou use as setas e Enter).
   Se for um cliente novo, só o nome é guardado. Não precisa de telefone, CPF nem nada mais.
3. Aperte **Enter** para ir ao **Produto** e escolha (Automóvel, Vida, Residencial...).
4. Se quiser, escolha a **Seguradora** (ela entra no nome do arquivo). Pode deixar em branco.
5. Clique em **Anexar PDFs** e escolha um ou vários arquivos de uma vez. Dá para tirar um que veio por engano
   (botão **Remover**).
6. Clique em **Salvar orçamento** (ou aperte **Ctrl+Enter** em qualquer campo).

Aparece a faixa verde **"Orçamento salvo"** e a tela volta limpa, com o cursor no nome, pronta para o próximo.
Embaixo fica "Último salvo", com o link **Abrir cliente** caso queira completar o cadastro na hora.

Mínimo para salvar: **nome + produto + pelo menos um PDF**. Se faltar algo, a tela avisa embaixo do campo.

## O que o sistema faz sozinho

- Cria o cliente (se for novo) e a cotação **"nova"**, com retorno marcado para **daqui a 3 dias**
  (aparece em "Cotações para retornar" no Início).
- **Copia** cada PDF para `C:\Rassan\Clientes\<nome do cliente>\Cotações`. O arquivo original **não é movido
  nem alterado**; continua onde estava.
- Nunca apaga nem sobrescreve arquivos: se já existir um nome igual, o novo ganha um número no final.

## Dois clientes com o mesmo nome

Se você digitar um nome que já existe, aparece **"Já existe cliente com este nome"** com duas opções:

- **Usar o existente** (já vem marcado), mostrando o produto e o CPF para você reconhecer quem é;
- **Criar outro com o mesmo nome**, que cria um cliente separado, com pasta separada (`Nome (2)`).

Se houver um cliente com esse nome na **Lixeira**, a tela avisa. Ele não é usado nem restaurado: um cliente novo é criado.

## Se algo der errado

- **Faixa vermelha com o motivo:** nada foi salvo. Corrija e tente de novo (o que você preencheu continua na tela).
- **Orçamento salvo, mas um PDF não foi anexado:** a faixa verde aparece e, logo abaixo, uma faixa vermelha lista
  qual arquivo falhou e por quê (por exemplo, "não é um PDF"). O orçamento ficou salvo; anexe o arquivo de novo
  pela tela **Cotações**. O original continua intacto.

## "Sem contato"

Cliente criado assim não tem telefone nem e-mail. Na lista de Clientes e na ficha ele ganha o selo
**sem contato**, só para você lembrar de completar quando der. Telefone e e-mail continuam opcionais
no cadastro completo; quando preenchidos, o sistema confere se estão completos (DDD + número, e-mail com @).
