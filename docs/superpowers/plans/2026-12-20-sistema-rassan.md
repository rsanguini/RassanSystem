# Sistema Rassan: Plano de construção

> **Para quem for executar:** SUB-HABILIDADE OBRIGATÓRIA: usar superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas `- [ ]` para acompanhamento.

**Objetivo:** programa de Windows, offline e de um único usuário, que guarda clientes, contratos, cotações, renovações, sinistros e PDFs da Rassan Seguros, com backup e restauração.

**Arquitetura:** Electron com três camadas. `src/shared` tem as regras puras (datas, ordenação, nomes de pasta e arquivo, retenção de backup), testadas sem banco nem tela. `src/main` tem banco criptografado, arquivos, backup e IPC. `src/renderer` tem as telas em React, que só falam com o `main` por uma API tipada (`window.api`).

**Stack:** Electron, React, TypeScript, electron-vite, SQLite criptografado com `better-sqlite3-multiple-ciphers` (SQLCipher), Vitest, React Testing Library, electron-builder (instalador NSIS), fonte Inter embutida via `@fontsource/inter`.

**Spec:** documento "Sistema de gestão Rassan: documento do projeto" (https://claude.ai/artifact/25GykgrkvMXSgwvvcqLtm7), aprovado em 20/12/2026. Protótipo das telas: https://claude.ai/artifact/Fq5qrmCyx5U66riQyDrogm (fonte local em `/home/claude/rassan/project/Main.dc.html`, usar como referência visual e de textos).

## Global Constraints

- Funciona 100% offline. Nenhuma chamada de rede, nenhuma fonte ou script de CDN.
- Um único usuário, uma senha cadastrada na primeira abertura. Sem contas.
- Interface em pt-BR; datas `dd/mm/aaaa` na tela; valores em R$.
- **Datas são strings ISO `AAAA-MM-DD` em todo o código** (nunca `Date` com fuso). "Hoje" é sempre um parâmetro.
- Cores: azul `#004182`, dourado `#A88E71` (só detalhes, nunca com texto branco pequeno), branco `#FFFFFF`. Fonte Inter. Botões altos (44 a 48 px), textos 15 a 16 px.
- Só nome e um contato são obrigatórios no cadastro de cliente.
- Nada é apagado de verdade: cancelar muda a situação; apagar cliente vai para a Lixeira por 90 dias.
- Confirmação antes de cancelar, marcar cotação como perdida, trocar vigência e mover para a Lixeira.
- Vencimento calculado: até 30 dias (destaque), 31 a 60 dias (aviso leve), vencido sem resposta no topo.
- Pastas no Windows: `C:\Rassan\Clientes\<Cliente>\<Produto - detalhe>\AAAA-MM-DD_Tipo_Seguradora.pdf`; banco e chaves em `C:\Rassan\Dados\`; backups em `C:\Rassan\Backups\`.
- Tipos de documento: cotação, apólice, proposta, boleto, outro.
- Produtos (10): automóvel, celular, residencial, vida, viagem, empresarial, condomínios, risco de engenharia, convênios médicos e saúde, serviços. Campos por produto na seção "Campos por produto" do spec.
- Etapas da cotação: nova, enviada, aguardando, fechada, perdida. Origem: WhatsApp, Instagram, indicação.
- Situações de renovação: sem contato, aguardando cliente, em negociação, renovado, não renovou. Sinistro: aberto, em análise, pago, negado ou encerrado.
- Cotações **não** são feitas no sistema (Agger faz); o sistema só registra pedido, andamento e PDFs.
- Backup: automático às 12h30 e ao fechar o programa, mais botão manual. Banco: um arquivo datado por backup; manter últimos 7 dias, um por semana nos últimos 2 meses, um por mês depois. PDFs: uma pasta espelhada (só copia novo ou alterado). Copia para a pasta local e, com disco externo conectado, também para ele. Aviso no Início se o disco externo está há mais de 7 dias sem cópia. Antes de restaurar, salvar o estado atual.
- Código de recuperação gerado no primeiro uso para impressão.
- **Nenhum dado real entra antes de o backup e a restauração serem testados** (Tarefa 12).

## Review Focus

1. Nome de cliente com acento, `/ \ : * ? " < > |`, ponto final, nomes reservados do Windows (`CON`, `NUL`) ou muito longo: a pasta tem de ser criada e o PDF salvo sem erro.
2. Backup interrompido (programa fechado, disco externo removido no meio da cópia): nunca pode substituir ou corromper uma cópia boa; escrever em arquivo temporário e renomear.
3. Senha errada, arquivo de banco ausente ou corrompido na abertura: mensagem clara em português, sem sobrescrever nada.
4. Dois clientes com o mesmo nome, ou dois PDFs com o mesmo nome de arquivo: nunca misturar pastas nem sobrescrever um PDF.
5. Datas: vigência que termina em 29/02, programa aberto durante a virada da meia-noite, contrato que vence hoje (0 dias) ou ontem (vencido).

---

## Estrutura de arquivos

```
src/shared/tipos.ts            tipos de domínio e listas (produtos, situações, etapas)
src/shared/dominio.ts          regras puras: vencimento, ordenação, filtros, nomes de pasta e arquivo
src/shared/retencao.ts         quais cópias de backup manter
src/shared/api.ts              interface Api (window.api) usada por main e renderer
src/main/cripto.ts             chave mestra, senha, código de recuperação
src/main/banco.ts              abrir banco criptografado e migrações
src/main/repos/*.ts            clientes, contratos, beneficiarios, cotacoes, documentos, sinistros, lixeira
src/main/arquivos.ts           pastas e PDFs no disco
src/main/backup.ts             backup, verificação, restauração, agendador
src/main/importador.ts         leitura das pastas antigas
src/main/ipc.ts                registra a API; src/main/index.ts: janela e ciclo de vida
src/preload/index.ts           expõe window.api
src/renderer/                  App, telas, componentes, tema
tests/                         espelha src (vitest); tests/ui para telas
```

---

### Tarefa 1: Projeto base e identidade visual (Etapa 1)

**Files:**
- Create: projeto electron-vite (template react-ts) em `/home/claude/rassan/app`, `src/renderer/tema.css`, `src/renderer/componentes/Botao.tsx`, `tests/ui/Botao.test.tsx`

**Interfaces:**
- Produces: `Botao({variante: 'primario'|'secundario'|'perigo', ...props})`; variáveis CSS `--azul`, `--dourado`, `--fundo` (`#F6F4F0`).

- [ ] **Passo 1:** `git init`; criar o projeto, instalar dependências do Stack, configurar `vitest` (jsdom) e scripts `dev`, `test`, `build`, `dist`.
- [ ] **Passo 2:** Teste `Botao renderiza o texto e altura mínima de 44px` e `variante perigo usa a cor #A4261C`; rodar e ver falhar.
- [ ] **Passo 3:** Implementar `Botao` e `tema.css` (Inter local, cores do spec); copiar `logo-branca.png` e `logo-colorida.png` de `/home/claude/rassan/assets/` para `src/renderer/assets/`.
- [ ] **Passo 4:** `npm test` passa e `npm run dev` abre uma janela vazia com o tema.
- [ ] **Passo 5:** Commit `base do projeto`.

### Tarefa 2: Regras puras do domínio (Etapas 1 e 3)

**Files:** Create `src/shared/tipos.ts`, `src/shared/dominio.ts`; Test `tests/shared/dominio.test.ts`

**Interfaces:**
- Produces:
  - `diasParaVencer(fim: string, hoje: string): number` (negativo = vencido)
  - `faixaVencimento(dias: number): 'vencido' | 'ate30' | 'de31a60' | 'em_dia'`
  - `ordenarRenovacoes(itens: ItemRenovacao[], modo: 'urgencia'|'vencimento'|'nome', hoje: string): ItemRenovacao[]` (urgência: sem contato, aguardando cliente, em negociação, renovado, não renovou; empate pelo vencimento mais próximo)
  - `filtrarRenovacoes(itens: ItemRenovacao[], f: {situacao?: SituacaoRenovacao; produto?: Produto}): ItemRenovacao[]`
  - `separarConcluidos(itens: ItemRenovacao[]): {ativos: ItemRenovacao[]; concluidos: ItemRenovacao[]}`
  - `nomePastaSegura(nome: string): string`; `nomeArquivoPdf(data: string, tipo: TipoDocumento, seguradora: string): string`
  - `nomeUnico(nome: string, existentes: string[]): string` (acrescenta ` (2)`, ` (3)`)

- [ ] **Passo 1:** Escrever os testes: `diasParaVencer('2027-01-09','2026-12-19') === 21`; vence hoje = 0; ontem = -1; `'2028-02-29'` a partir de `'2028-02-28'` = 1; `faixaVencimento(30)==='ate30'`, `31 → 'de31a60'`, `61 → 'em_dia'`, `-1 → 'vencido'`; ordenação por urgência coloca "sem contato" antes de "renovado" e usa vencimento no empate; `nomePastaSegura('João/Silva: CON.')` não contém `/ : .` final e `nomePastaSegura('CON')` não é nome reservado; `nomePastaSegura` limita a 80 caracteres; `nomeArquivoPdf('2026-01-09','apolice','Porto Seguro') === '2026-01-09_Apolice_PortoSeguro.pdf'`; `nomeUnico('a.pdf',['a.pdf']) === 'a (2).pdf'`.
- [ ] **Passo 2:** Rodar e ver falhar.
- [ ] **Passo 3:** Implementar em `dominio.ts`; aritmética de datas com `Date.UTC` sobre as partes da string, sem fuso local.
- [ ] **Passo 4:** Rodar e ver passar. **Passo 5:** Commit `regras do domínio`.

### Tarefa 3: Senha, chave mestra e código de recuperação (Etapa 1)

**Files:** Create `src/main/cripto.ts`; Test `tests/main/cripto.test.ts`

**Interfaces:**
- Produces:
  - `criarChaves(senha: string): {chaveMestra: Buffer; arquivo: ArquivoChaves; codigoRecuperacao: string}`
  - `abrirComSenha(arquivo: ArquivoChaves, senha: string): Buffer` (lança `SenhaIncorreta`)
  - `abrirComCodigo(arquivo: ArquivoChaves, codigo: string): Buffer` (lança `CodigoIncorreto`)
  - `trocarSenha(arquivo: ArquivoChaves, chaveMestra: Buffer, novaSenha: string): ArquivoChaves`
  - `ArquivoChaves = {versao: 1; salSenha: string; chaveMestraPorSenha: string; salCodigo: string; chaveMestraPorCodigo: string}` (base64, JSON em `chaves.json`)

- [ ] **Passo 1:** Testes: senha correta devolve a mesma chave; senha errada lança `SenhaIncorreta`; código aceita maiúsculas/minúsculas e hífens; após `trocarSenha`, a senha antiga falha e a nova abre a mesma chave; código de recuperação tem 5 grupos de 5 caracteres sem `0O1I`.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar: chave mestra de 32 bytes aleatórios; `scrypt` deriva a chave de cada segredo; AES-256-GCM embrulha a chave mestra (uma cópia por senha, outra por código). **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 4: Banco criptografado e esquema (Etapas 1 e 2)

**Files:** Create `src/main/banco.ts`, `src/main/migracoes/001_inicial.sql`; Test `tests/main/banco.test.ts`

**Interfaces:**
- Consumes: `chaveMestra: Buffer` da Tarefa 3.
- Produces: `abrirBanco(caminho: string, chaveMestra: Buffer): Db` (lança `BancoIlegivel` se chave errada ou arquivo corrompido); `migrar(db: Db): void`.
- Tabelas: `clientes`, `contratos` (`renovado_de` nulo ou id; `campos_produto` JSON), `beneficiarios`, `cotacoes`, `documentos` (`caminho_relativo` único), `sinistros`, `historico`; `clientes.apagado_em` nulo ou data.

- [ ] **Passo 1:** Testes: banco criado com a chave abre de novo com a mesma chave; com chave diferente lança `BancoIlegivel`; arquivo truncado lança `BancoIlegivel` e **não** é alterado (comparar hash antes e depois); `migrar` é idempotente; o conteúdo do arquivo no disco não contém o texto de um nome inserido.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar com `better-sqlite3-multiple-ciphers` (`pragma key`, `foreign_keys=on`) e controle de versão em `PRAGMA user_version`. **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 5: Primeira abertura, login e estrutura do app (Etapa 1)

**Files:** Create `src/shared/api.ts`, `src/main/index.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/App.tsx`, `src/renderer/telas/PrimeiroAcesso.tsx`, `Login.tsx`, `src/renderer/componentes/Menu.tsx`; Test `tests/ui/acesso.test.tsx`

**Interfaces:**
- Produces (`Api`): `estadoInicial(): Promise<'primeiro_acesso'|'bloqueado'>`; `criarAcesso(senha: string): Promise<{codigoRecuperacao: string}>`; `entrar(senha: string): Promise<{ok: true} | {ok: false; motivo: 'senha_incorreta'|'banco_ilegivel'}>`; `entrarComCodigo(codigo: string, novaSenha: string)`; `trocarSenha(atual: string, nova: string)`.
- Menu: Início, Clientes, Cotações, Renovações, Sinistros, Cancelamentos, Lixeira, Configurações (ordem e rótulos do protótipo).

- [ ] **Passo 1:** Testes de UI com `window.api` simulada: primeiro acesso exige senha com 8+ caracteres e confirmação igual; mostra o código de recuperação e só avança após marcar "Imprimi ou guardei o código"; login com senha errada mostra "Senha incorreta."; `banco_ilegivel` mostra "Não foi possível abrir os dados. Restaure um backup em Configurações." sem apagar nada.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar telas conforme `Login.dc.html` do protótipo; `main` cria `C:\Rassan\Dados\` e `chaves.json`; janela única, sem menu do Electron, sem DevTools em produção. **Passo 4:** Ver passar e testar manualmente o fluxo no `npm run dev`. **Passo 5:** Commit.

### Tarefa 6: Clientes, busca, ficha e Lixeira (Etapa 1)

**Files:** Create `src/main/repos/clientes.ts`, `lixeira.ts`, `src/renderer/telas/Clientes.tsx`, `Ficha.tsx`, `Lixeira.tsx`; Test `tests/main/clientes.test.ts`, `tests/ui/clientes.test.tsx`

**Interfaces:**
- Produces: `criarCliente(db, d: NovoCliente): Cliente`; `achaDuplicado(db, doc: string): Cliente | null` (compara só dígitos de CPF/CNPJ); `buscarClientes(db, f: {texto?: string; tipo?: 'pessoa'|'empresa'; vence30?: boolean}, hoje: string): ResumoCliente[]` (ordem alfabética pt-BR; busca por nome, CPF, CNPJ ou placa, ignorando acento e caixa); `moverParaLixeira(db, id: number, hoje: string): void`; `restaurarCliente(db, id: number): void`; `esvaziarVencidos(db, hoje: string): number` (apagados há mais de 90 dias; só roda no início do programa).

- [ ] **Passo 1:** Testes: cadastro só com nome e telefone funciona; sem contato é recusado; CPF repetido (com ou sem pontuação) devolve o duplicado e a tela mostra o aviso mas permite continuar; busca `joao` acha `João`; busca por placa acha o cliente; cliente na lixeira some de `buscarClientes` e volta com `restaurarCliente`; `esvaziarVencidos('2027-03-11')` remove quem foi apagado em `2026-12-10` e mantém quem foi apagado em `2026-12-20`; mover para a Lixeira pede confirmação na tela.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar repositório, IPC e telas (chips de filtro Todos/Pessoa/Empresa/Vence em 30 dias como no protótipo). **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 7: Contratos, campos por produto e beneficiários (Etapa 2)

**Files:** Create `src/shared/produtos.ts`, `src/main/repos/contratos.ts`, `beneficiarios.ts`, `src/renderer/componentes/FormContrato.tsx`; Test `tests/main/contratos.test.ts`

**Interfaces:**
- Produces: `CAMPOS_PRODUTO: Record<Produto, {chave: string; rotulo: string; obrigatorio: boolean}[]>` (conforme seção "Campos por produto" do spec; só produto, seguradora e fim da vigência são obrigatórios); `criarContrato(db, d: NovoContrato): Contrato` (inclui número da apólice, início e fim, prêmio, forma de pagamento); `cancelarContrato(db, id, data: string, motivo: string): void`; `reativarContrato(db, id): void`; `adicionarBeneficiario(db, contratoId, b: NovoBeneficiario): void`; `darSaidaBeneficiario(db, id, data: string): void`; `vidasAtivas(db, contratoId): number`.

- [ ] **Passo 1:** Testes: contrato de automóvel guarda placa, modelo, ano e proteção em `campos_produto`; produto fora da lista é recusado; cancelar muda a situação, grava data e motivo no histórico e não remove a linha; reativar volta a "ativo" e registra no histórico; `vidasAtivas` não conta quem tem data de saída; plano de saúde exige data de aniversário do contrato.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar; a ficha lista contratos com selos de vencimento (`faixaVencimento`) e, para planos empresariais, a tabela de beneficiários (mostra 4, com "ver todos"). **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 8: PDFs nas pastas do Windows (Etapa 2)

**Files:** Create `src/main/arquivos.ts`, `src/main/repos/documentos.ts`; Test `tests/main/arquivos.test.ts`

**Interfaces:**
- Consumes: `nomePastaSegura`, `nomeArquivoPdf`, `nomeUnico` (Tarefa 2).
- Produces: `anexarPdf(db, raizClientes: string, o: {clienteId: number; contratoId?: number; origem: string; tipo: TipoDocumento; data: string; seguradora: string}): Promise<Documento>` (copia, nunca move; confere extensão `.pdf`); `pastaDoCliente(db, raizClientes, clienteId): string` (cria se não existir; mesmo nome de cliente recebe sufixo ` (2)` e a pasta fica gravada no banco, então renomear o cliente **não** renomeia a pasta); `abrirPasta(caminho: string)` e `abrirPdf(caminho: string)` via `shell`.

- [ ] **Passo 1:** Testes em pasta temporária: cliente `Maria/Silva: ` cria pasta válida; dois clientes "Maria Silva" ficam em pastas diferentes; dois PDFs com o mesmo nome viram `...pdf` e `... (2).pdf` sem sobrescrever; arquivo que não é PDF é recusado; o original continua onde estava; caminho gravado no banco é relativo à raiz.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar; botões "Anexar PDF", "Abrir PDF" e "Abrir pasta" na ficha. **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 9: Início, vencimentos e Renovações (Etapa 3)

**Files:** Create `src/main/repos/renovacoes.ts`, `src/renderer/telas/Inicio.tsx`, `Renovacoes.tsx`; Test `tests/main/renovacoes.test.ts`, `tests/ui/renovacoes.test.tsx`

**Interfaces:**
- Consumes: `ordenarRenovacoes`, `filtrarRenovacoes`, `separarConcluidos`, `faixaVencimento`.
- Produces: `listarRenovaveis(db, hoje: string, ate: number = 60): ItemRenovacao[]` (contratos ativos que vencem em até 60 dias ou já vencidos sem resposta); `marcarRenovacao(db, contratoId, situacao: SituacaoRenovacao): void`; `renovar(db, contratoId, nova: {inicio: string; fim: string; premio?: number; seguradora?: string}): Contrato` (cria a nova vigência com `renovado_de` apontando para a anterior e mantém a antiga no histórico).

- [ ] **Passo 1:** Testes: `renovar` cria contrato novo ligado ao antigo e o antigo continua visível; `marcarRenovacao('renovado')` não cria vigência sozinha (a tela abre o formulário de nova vigência); "não renovou" aparece em Cancelamentos com tipo "Não renovou". UI: padrão ordena por urgência e recolhe concluídos em "Ver concluídos (n)"; filtro de situação e de produto; ordenar por nome; ao marcar, o item fica destacado por 1,8 s antes de mudar de lugar (teste com timers falsos); cartões do Início contam 30 dias, 31 a 60 e cotações para retornar; o contador usa `hoje` do relógio local e recalcula quando passa da meia-noite com o programa aberto.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar conforme o protótipo. **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 10: Cotações (Etapa 4)

**Files:** Create `src/main/repos/cotacoes.ts`, `src/renderer/telas/Cotacoes.tsx`; Test `tests/main/cotacoes.test.ts`

**Interfaces:**
- Produces: `criarCotacao(db, d: {clienteId: number; produto: Produto; origem: 'whatsapp'|'instagram'|'indicacao'; retornarEm?: string}): Cotacao`; `mudarEtapa(db, id, etapa: Etapa, motivo?: string): void` (perdida exige motivo); `fecharCotacao(db, id, contrato: NovoContrato): Contrato` (move para "fechada", cria o contrato e liga os documentos da cotação a ele sem copiar arquivos).

- [ ] **Passo 1:** Testes: perdida sem motivo é recusada; fechar cria contrato com os mesmos cliente e produto e os documentos aparecem nele; cotação perdida guarda o motivo; lista de "para retornar" ordena por data. **Passo 2:** Ver falhar. **Passo 3:** Implementar quadro com cinco colunas e botões de avanço do protótipo; confirmação ao marcar perdida. **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 11: Sinistros e Cancelamentos (Etapa 4)

**Files:** Create `src/main/repos/sinistros.ts`, `src/renderer/telas/Sinistros.tsx`, `Cancelamentos.tsx`; Test `tests/main/sinistros.test.ts`

**Interfaces:**
- Produces: `abrirSinistro(db, d: {contratoId: number; data: string; tipo: string}): Sinistro`; `mudarSituacaoSinistro(db, id, s: SituacaoSinistro): void`; `listarSinistros(db): Sinistro[]` (abertos e em análise primeiro, depois data); `listarCancelados(db): ItemCancelado[]` (cancelados no meio da vigência e "não renovou", com tipo, data e motivo).

- [ ] **Passo 1:** Testes: sinistro fica ligado ao contrato e aparece na ficha; mudar situação grava histórico; ordem lista abertos antes de pagos; cancelado e não renovado aparecem juntos com o tipo certo; reativar tira da lista. **Passo 2:** Ver falhar. **Passo 3:** Implementar; PDFs do sinistro usam `anexarPdf` com tipo "outro". **Passo 4:** Ver passar. **Passo 5:** Commit.

### Tarefa 12: Backup, restauração e agendamento (Etapa 5)

**Files:** Create `src/shared/retencao.ts`, `src/main/backup.ts`, `src/renderer/telas/Configuracoes.tsx`; Test `tests/shared/retencao.test.ts`, `tests/main/backup.test.ts`

**Interfaces:**
- Produces:
  - `selecionarParaManter(copias: {arquivo: string; criadaEm: string}[], hoje: string): string[]` (últimos 7 dias todos; uma por semana até 2 meses; uma por mês depois; sempre a mais recente)
  - `executarBackup(o: {raizDados: string; raizClientes: string; pastaBackups: string; pastaExterna?: string; agora: string}): Promise<ResultadoBackup>` (`{local: boolean; externo: boolean; conferido: boolean; arquivo: string}`)
  - `verificarCopia(arquivo: string, chaveMestra: Buffer): boolean` (abre e roda `PRAGMA integrity_check`)
  - `restaurar(o: {copia: string; raizDados: string; chaveMestra: Buffer; agora: string}): Promise<void>` (salva antes o estado atual em `Backups\antes-da-restauracao-AAAA-MM-DD-HHMM`)
  - `agendarBackups(executar: () => Promise<void>, relogio: Relogio): {parar(): void}` (12h30 diário; ao abrir, se hoje já passou das 12h30 sem backup, executa; o programa também chama `executar` em `before-quit`)

- [ ] **Passo 1:** Testes de retenção: 20 cópias diárias mantêm as 7 mais recentes, uma por semana e a mais antiga de cada mês; com uma única cópia, ela é mantida. Testes de backup em pasta temporária: gera arquivo datado do banco (usando `VACUUM INTO`, nunca copiando o arquivo aberto) e espelha PDFs sem recopiar iguais; **falha no meio da cópia deixa as cópias anteriores intactas** (copiar para `.tmp` e renomear); disco externo ausente devolve `externo: false` sem erro; `verificarCopia` falha para arquivo truncado; `restaurar` guarda o estado atual antes e depois o banco restaurado abre; relógio simulado dispara às 12h30 e no catch-up.
- [ ] **Passo 2:** Ver falhar. **Passo 3:** Implementar; Configurações mostra último backup (local e externo), botão "Fazer backup agora" e "Restaurar de um backup" com texto "Apagou um cliente sem querer? Use a Lixeira". O Início mostra o aviso quando o externo passa de 7 dias. **Passo 4:** Ver passar.
- [ ] **Passo 5 (portão manual):** com dados de exemplo, fazer backup, apagar o banco, restaurar e conferir clientes e PDFs; repetir com o disco externo removido no meio. Só com isso OK dados reais podem entrar. **Passo 6:** Commit.

### Tarefa 13: Instalador e verificação final (Etapas 5 e 6)

**Files:** Create `electron-builder.yml`, `docs/instalacao.md`; Test `tests/ui/fluxo-completo.test.ts`

- [ ] **Passo 1:** Teste de fluxo com dados de exemplo (equivalente ao protótipo): criar acesso, cadastrar cliente com contrato de automóvel, anexar PDF, ver vencimento no Início, marcar renovação, abrir sinistro, mover cliente para a Lixeira e restaurar, fazer backup.
- [ ] **Passo 2:** Ver falhar, corrigir o que faltar; rodar `npm test` inteiro.
- [ ] **Passo 3:** Configurar `electron-builder` (NSIS, instalação por usuário, atalho na área de trabalho, ícone com o logo); `npm run dist` gera o `.exe`. Verificar que não há requisições de rede (sem internet o programa abre e funciona).
- [ ] **Passo 4:** `docs/instalacao.md` em português: instalar, primeira abertura, onde ficam as pastas, como guardar o código de recuperação, como conectar o HD externo, ativar BitLocker (Windows Pro) ou criptografia do dispositivo. **Passo 5:** Commit.

### Tarefa 14: Importação das pastas atuais (Etapa 6; só depois da Tarefa 12)

**Files:** Create `src/main/importador.ts`, `src/renderer/telas/Importar.tsx`; Test `tests/main/importador.test.ts`

**Interfaces:**
- Produces: `analisarPastas(o: {pastaOrcamentos: string; pastaBoletos: string}): PlanoImportacao` (`{clientes: {nome: string; pdfs: {origem: string; tipo: TipoDocumento}[]}[]; ignorados: string[]}`; junta as duas pastas pelo nome do cliente, sem diferenciar acento e caixa; PDFs de Orçamentos viram "cotação", de Boletos viram "boleto"); `executarImportacao(db, raizClientes: string, plano: PlanoImportacao): Promise<{clientes: number; pdfs: number}>` (copia, nunca move nem altera os originais; ignora clientes já existentes pelo nome e anexa só os PDFs novos).

- [ ] **Passo 1:** Testes: "Maria Silva" em Orçamentos e "maria silva" em Boletos viram um cliente com PDFs dos dois tipos; arquivos que não são PDF vão para `ignorados`; os originais continuam intactos e com o mesmo hash; rodar duas vezes não duplica clientes nem PDFs. **Passo 2:** Ver falhar. **Passo 3:** Implementar o assistente: mostra a lista do que vai importar para conferência antes de executar. **Passo 4:** Ver passar; testar com cópia das pastas reais (cerca de 30 clientes) depois de a Tarefa 12 estar aprovada. **Passo 5:** Commit.

---

## Autoverificação

- **Cobertura:** telas (Início, Clientes, Ficha, Cotações, Renovações, Sinistros, Cancelamentos, Lixeira, Configurações) nas Tarefas 5 a 12; regras e etapas do spec cobertas; ideias de "para depois" ficam fora (YAGNI).
- **Consistência de nomes:** funções de `dominio.ts` e `retencao.ts` são usadas com as mesmas assinaturas nas Tarefas 6 a 12.
- **Perguntas abertas do spec que o plano assume:** Windows Pro/Home não verificado (instruções cobrem os dois casos na Tarefa 13); fonte original da Rassan desconhecida (usa Inter); nomes das etapas aceitos como estão; número de PDFs a importar desconhecido (a Tarefa 14 mostra o total antes de importar).
