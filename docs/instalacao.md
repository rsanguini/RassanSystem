# Como instalar o Sistema Rassan (e primeiros passos)

> **Aviso honesto:** o programa e o instalador foram preparados, mas **ainda não foram testados em um
> computador Windows de verdade**. Alguns textos, telas e menus podem ser um pouco diferentes do descrito aqui.

O programa funciona **sem internet**. Ele não envia nada para fora do computador: os dados ficam só nas
pastas `C:\Rassan`. (O Windows pode guardar alguns arquivos técnicos do programa em outros lugares; eles não
contêm seus dados e não importam para o backup.) A internet só é necessária para copiar o instalador para o computador (por exemplo,
baixando-o ou levando-o num pen drive).

## 1. Instalar

1. Dê dois cliques no arquivo **Sistema-Rassan-Instalador-X.Y.Z.exe** (os números mudam a cada versão).
2. Na primeira vez, o Windows pode mostrar uma tela azul: **"O Windows protegeu seu computador"**.
   Isso acontece porque o instalador **não tem assinatura digital** (assinar custa caro e não é
   necessário para este uso). Não é um defeito nem um vírus. Se o arquivo veio de quem desenvolveu o
   programa:
   - clique em **Mais informações**;
   - clique em **Executar assim mesmo**.
3. Siga o instalador. Ele instala **só para o seu usuário do Windows**; não pede senha de administrador.
   Você pode aceitar a pasta sugerida ou escolher outra.
4. No final, o programa cria um **atalho na Área de Trabalho** e outro no **Menu Iniciar**, ambos chamados
   "Sistema Rassan".

Atualizar para uma versão nova: rode o instalador novo por cima. Os dados em `C:\Rassan` não são tocados.
Desinstalar o programa também **não apaga** `C:\Rassan`.

## 2. Primeira abertura

1. Abra o **Sistema Rassan** pelo atalho. Na primeira vez ele pede para **criar uma senha** (mínimo de 8
   caracteres). Escolha uma que você consiga lembrar; ninguém consegue recuperá-la por você.
2. Em seguida o programa mostra o **código de recuperação**: um código com cinco grupos de letras e números.
   - Clique em **Imprimir** e **guarde o papel em um lugar seguro** (gaveta ou cofre, **não** no computador).
   - **Ele é a única forma de voltar a entrar se você esquecer a senha**, e **não aparece de novo**.
   - Só então marque **"Imprimi ou guardei o código"** e clique em **Continuar**.
3. Nas próximas vezes, basta digitar a senha. Se esquecer, use **Esqueci a senha** na tela de entrada e
   digite o código de recuperação para criar uma senha nova.

## 3. Onde ficam os arquivos

| Pasta | O que tem |
|---|---|
| `C:\Rassan\Dados` | o banco de dados (criptografado) e as chaves |
| `C:\Rassan\Clientes` | os PDFs, uma pasta por cliente |
| `C:\Rassan\Backups` | as cópias de segurança |

**Não mova, não renomeie e não apague essas pastas, nem arquivos dentro de `Dados`.** O programa procura
tudo exatamente nesses lugares. Você pode abrir `Clientes` para olhar os PDFs, mas faça as mudanças pelo
programa.

## 4. Backup (cópia de segurança)

- O programa faz o backup **sozinho todo dia às 12h30, desde que esteja aberto e a senha já tenha sido
  digitada**. **Ao fechar o programa** ele também faz uma cópia. Também há o botão
  **Fazer backup agora** em **Configurações**.
- Cada backup guarda os dados e uma cópia dos PDFs. Ficam as cópias dos últimos 7 dias, uma por semana nos
  últimos 2 meses e uma por mês depois disso.
- **Cópia só no mesmo computador não basta**: se o computador for roubado, queimar ou quebrar, ela vai junto.
  Use um **disco externo** (pen drive ou HD).

**Conectar o disco externo**

1. Ligue o disco externo no computador.
2. Abra o programa, vá em **Configurações** e clique em **Escolher disco externo**.
3. Escolha uma pasta **dentro do disco externo** (por exemplo `E:\Backup Rassan`; crie a pasta se não existir).
   Não escolha uma pasta dentro de `C:\Rassan`.
4. Deixe o disco **ligado antes das 12h30** ou na hora de fechar o programa. Se o disco não estiver
   conectado, o backup continua sendo feito no computador, e o programa avisa no **Início** quando o disco
   externo está há mais de 7 dias sem receber cópia.
5. Depois de fechar o programa (ele pode levar alguns segundos fazendo o backup), aí sim retire o disco.
   Nunca o tire enquanto o backup estiver em andamento.

## 5. Restaurar os dados

Se os dados se perderam ou estragaram, ou se você trocou de computador, **não apague nada** e siga:

- No mesmo computador, com o programa abrindo: **Configurações → Restaurar de um backup**, ou, se o
  programa nem abre os dados, o botão **Restaurar de um backup** na tela de entrada.
- Computador novo ou nada funcionou: veja **`docs/recuperacao.md`**.
- Para conferir, com dados de exemplo e antes de usar dados de verdade, que o backup e a restauração
  funcionam neste computador, faça a lista de **`docs/verificacao-backup.md`**.

## 6. Proteger o computador com criptografia (BitLocker)

Os dados do programa já são criptografados. Mesmo assim, ligue também a criptografia do próprio Windows:
ela protege **todo** o disco (inclusive os PDFs em `C:\Rassan\Clientes` e as cópias de backup) se o computador
for perdido ou roubado.

Há dois nomes, conforme a edição do Windows. Para saber qual você tem, abra **Configurações → Sistema →
Sobre** e veja "Edição" (Home ou Pro). Os nomes dos menus podem mudar um pouco entre versões do Windows; se
não encontrar, digite **BitLocker** ou **criptografia** na busca do Windows.

- **Windows Pro** (ou Enterprise/Education): **BitLocker**. Abra o **Painel de Controle →
  Criptografia de Unidade de Disco BitLocker**, clique em **Ativar o BitLocker** na unidade `C:` e siga os
  passos. **Guarde a chave de recuperação** que ele mostrar (impressa ou em uma conta Microsoft), em lugar
  separado do computador.
- **Windows Home**: **Criptografia do dispositivo**, quando o computador é compatível. Abra
  **Configurações → Privacidade e segurança → Criptografia do dispositivo** e ative. Se essa opção não
  aparecer, o computador não é compatível; nesse caso a proteção fica por conta da criptografia do próprio
  programa e do cuidado com o acesso físico ao computador.

## Para quem mantém o programa (desenvolvedor/dono)

**Gerar o instalador.** O `.exe` só pode ser gerado no Windows. Duas formas:

1. **GitHub Actions**: na aba *Actions* do repositório, workflow **Instalador do Windows → Run workflow**
   (ou criando uma tag `v0.1.0`). Ele roda os testes, o build, `npm run check:offline`, `npm run smoke:native`,
   gera o instalador, confere o módulo nativo dentro do pacote e deixa o `.exe` como *artifact* para baixar.
   Esse arquivo `.github/workflows/build-windows.yml` ainda **não foi executado**.
2. **Em um computador com Windows** (Node.js LTS instalado): dentro da pasta `app`, rode `npm ci`,
   `npm test`, `npm run dist`. O instalador sai em `app\dist\`.

**Módulo nativo (SQLCipher).** O `better-sqlite3-multiple-ciphers` é um módulo N-API e já vem compilado
para Windows 64 bits (`prebuilds/win32-x64.node`). Por isso o `electron-builder.yml` usa `npmRebuild: false`:
o instalador **não recompila** nada e não precisa de Visual Studio/compiladores. O `.node` fica fora do
`app.asar` (`asarUnpack`), e o `scripts/smoke-native.cjs --packaged` (lista abaixo) confere isso.

**O que ainda precisa ser verificado no Windows** (nada disso foi possível no ambiente de desenvolvimento,
que é Linux):

- [ ] O instalador é gerado (`npm run dist`) e instala por usuário, com atalhos na Área de Trabalho e no Menu
      Iniciar, ícone com o logo e escolha da pasta de instalação.
- [ ] `npm run smoke:native` passa; e, depois do `dist`, `node scripts/smoke-native.cjs --packaged
      dist\win-unpacked\resources` passa (o módulo SQLCipher carrega de `app.asar.unpacked`).
- [ ] Prova no próprio Electron 45. O `Sistema Rassan.exe` é um programa de janela: se for chamado direto no
      PowerShell, ele **não espera nem mostra a saída**, e pareceria que passou. Faça assim, na pasta `app`:
      1. `$env:ELECTRON_RUN_AS_NODE = '1'`
      2. `$p = Start-Process -FilePath '.\dist\win-unpacked\Sistema Rassan.exe' -ArgumentList 'scripts\smoke-native.cjs','--packaged','dist\win-unpacked\resources' -Wait -PassThru -RedirectStandardOutput saida.txt -RedirectStandardError erro.txt`
      3. `Get-Content saida.txt, erro.txt` — tem de aparecer uma linha começando com **OK:**
      4. `$p.ExitCode` — tem de ser **0**.
      Se falhar com o Electron 45, desça a versão do `electron` em `package.json`. (É a mesma receita do
      workflow `build-windows.yml`.)
- [ ] A janela abre e as telas aparecem certas (nunca foram vistas em uma janela real): entrar, cadastrar,
      ficha, Início, Renovações, Cotações, Sinistros, Cancelamentos, Lixeira, Configurações.
- [ ] Abrir PDF e abrir a pasta do cliente (`shell.openPath`) e as caixas de escolher PDF e disco externo.
- [ ] Fechar o programa faz o backup final a tempo (`before-quit`) e a janela não trava.
- [ ] Sem internet (adaptador desligado) o programa abre e funciona.
- [ ] A tela do SmartScreen aparece como descrito acima e o instalador roda com "Executar assim mesmo".
- [ ] A lista de `docs/verificacao-backup.md` inteira, com o disco externo de verdade. **Nenhum dado real
      entra antes disso.**
