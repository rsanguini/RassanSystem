# Importar as pastas antigas (Orçamentos e Boletos)

O importador traz para o sistema os PDFs que você já tem escaneados, criando um cliente para cada pasta.

> **Faça isto só depois** de a lista de `docs/verificacao-backup.md` estar toda marcada e assinada
> (backup e restauração testados). Antes disso, nenhum dado real deve entrar no sistema.

## O que ele faz

- Lê duas pastas: **Orçamentos** e **Boletos**. Dentro de cada uma, espera **uma subpasta por cliente**
  (pode haver subpastas dentro da pasta do cliente; até 6 níveis).
- Junta as duas pastas pelo nome do cliente, sem diferenciar acento nem maiúsculas
  (`Maria Silva` e `maria silva` viram um cliente só). Vale a grafia da pasta Orçamentos.
- PDFs de Orçamentos viram documentos do tipo **Cotação**; PDFs de Boletos, do tipo **Boleto**.
- A data do documento é a **data de modificação do arquivo**. A seguradora fica em branco
  (o nome do arquivo usa `SemSeguradora`); você pode ajustar depois.
- Cada cliente novo é criado como **pessoa**, com o telefone **"Não informado"** (o cadastro exige um
  contato e as pastas antigas não têm) e uma observação "Importado das pastas antigas". Preencha o
  telefone ou e-mail quando for atendendo cada cliente.

## O que ele nunca faz

- **Só copia.** Os arquivos originais não são movidos, renomeados, alterados nem apagados.
- Não importa o que não é PDF, atalhos, nem PDFs soltos fora de uma pasta de cliente. Tudo isso aparece
  numa lista de "itens que ficam de fora" antes de você confirmar.
- Não recria nem restaura um cliente que está na **Lixeira** com o mesmo nome (ele aparece no resumo no fim).
- Não duplica: se o cliente já existe (mesmo nome), só entram os PDFs que ele ainda não tem
  (comparados pelo conteúdo, não pelo nome). Rodar duas vezes não cria nada repetido.
- Um PDF com problema (arquivo estragado, aberto em outro programa, sem permissão) não interrompe os
  outros: aparece na lista de falhas no final, com o motivo em português.
- Não copia nada sem backup: ao clicar **Importar agora**, o sistema faz um backup antes. Se a cópia local
  não der certo, aparece "Não foi possível fazer o backup antes de importar. Nada foi copiado."
- Recusa a mesma pasta para Orçamentos e Boletos, uma pasta dentro da outra, e pastas dentro (ou acima)
  de `C:\Rassan`.
- Recusa pastas grandes demais (mais de 500 clientes ou 10.000 PDFs): quase sempre é a pasta errada
  (por exemplo, o disco `C:` inteiro). A leitura para cedo, sem travar o programa.
- Se a data de modificação de um arquivo for inválida, usa a data de hoje.

## Como usar

1. **Teste primeiro com uma cópia.** Copie as pastas Orçamentos e Boletos para um lugar de teste (por
   exemplo, para a área de trabalho) e importe a cópia primeiro. Confira alguns clientes e PDFs
   (abrir o PDF, abrir a pasta do cliente). Se não gostar do resultado, use a lista de backups em
   Configurações para voltar ao estado de antes (ou restaure o backup feito antes da importação).
2. Faça um **backup manual** (Configurações → Fazer backup agora) antes de importar.
3. Abra **Configurações → Importar pastas antigas**.
4. Escolha a pasta **Orçamentos** e a pasta **Boletos** e clique em **Conferir**.
5. Leia a lista: nome de cada cliente, quantas cotações e quantos boletos, e os itens que ficam de fora.
   Se algo estiver estranho, feche a tela sem importar: nada foi copiado até aqui.
6. Clique em **Importar agora**. No fim aparece o resumo (clientes novos, PDFs copiados, repetidos,
   clientes na Lixeira, falhas).
7. Se as pastas mudarem entre a conferência e a importação, o sistema recusa e pede para conferir de novo.
8. Faça outro **backup manual** depois de conferir o resultado.
