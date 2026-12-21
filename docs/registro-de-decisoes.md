# Registro de decisões e pendências menores (execução do plano)

Copiado do registro interno da execução. Linhas 'Ruling' são decisões tomadas durante a construção; 'minor (deferred)' são detalhes adiados.

```
# SDD ledger — plan: /home/claude/rassan/docs/superpowers/plans/2026-12-20-sistema-rassan.md
Branch: sistema-rassan (repo /home/claude/rassan; app goes in /home/claude/rassan/app)
Spec: doc do projeto (claude.ai artifact 25GykgrkvMXSgwvvcqLtm7), not on disk; plan carries its constraints.
Ruling: headings renamed "Tarefa N" -> "Task N" so scripts work — why: task-brief needs literal "Task" — cost if wrong: none.
Ruling: Task 1 git init already done at repo root /home/claude/rassan (app is a subfolder) — why: docs/protótipo live there too — cost: none.
Preflight table (interfaces shared between tasks):
| T2->T6,T8,T9 | dominio fns consumed with same signatures | ok |
| T3->T4,T5 | chaveMestra Buffer | ok |
| T4->T6-T12 | Db type from banco.ts | ok |
| T7->T9,T10 | Contrato/NovoContrato types: define in src/shared/tipos.ts (T2) and extend only there | ruling: tipos.ts is the single home for domain types |
| T8->T11,T14 | anexarPdf | ok |
| T5 Api in src/shared/api.ts extended by later tasks | ruling: each task adds its methods to Api |
Per-task self-consistency: all ok. Note: Windows-only paths (C:\Rassan) must be configurable roots (tests use temp dirs).
Task 1: impl 6e373eb, review: approved w/ Important#1 (dev CSP) -> fix round 1 commit 86de599 (re-review pending)
Handoff to Task 4: native module needs electron-builder install-app-deps/npmRebuild + asarUnpack **/*.node; Windows smoke test of encrypted DB early; if Electron 45 ABI fails, step Electron down.
Handoff to Task 5: confirm `npm run dev` renders (needs display; ask user to check on their PC at end).
Ruling: Task 1 fix (15-line dev-only CSP plugin, 86de599) verified by controller reading the diff instead of a second reviewer — why: tiny, mechanical, prod CSP checked by implementer via build output — cost if wrong: blank dev window, caught at first manual run.
Task 1: complete (commits 61762fd..86de599, review approved, fix verified)
Task 2: complete (commits 86de599..a32608f, review clean; minors deferred: _hoje unused in ordenarRenovacoes, reserved-name '_' can exceed 80 chars by 1, tests for reserved names use regex not exact outputs)
Task 3: impl 30c0a7d; review: Needs fixes (Important: malformed-file raw TypeError; versao unchecked; corrupt vs wrong password indistinguishable)
Ruling: also bump scrypt to N=2^17 (maxmem 256MiB) and add chaveMestra length guard in trocarSenha during fix round — why: no released files yet, changing params later needs versao bump; cost if wrong: ~0.4s per login.
Task 3: minor (deferred): dash-variant normalization in recovery code; NFC equivalence test; tag/nonce tamper tests; empty-password policy belongs to Task 5 UI (min 8 chars enforced there)
Task 3: fix round 1/5 (3 addressed, 0 open; commits 30c0a7d..f943007)
Task 3: complete (commits a32608f..f943007, review clean after 1 fix round)
Task 3: minor (deferred): cripto.ts reformatted to double quotes+semicolons, inconsistent with repo style (no semis, single quotes) — add .prettierrc / normalize in final review; cripto test file ~10s (scrypt N=2^17)
Style note for later dispatches: repo style = single quotes, no semicolons.
Task 4: impl 1e50689 (postinstall install-app-deps skipped: needs network; Windows rebuild must happen on Windows/CI at Task 13)
Task 4: review Needs fixes (Important: abrirBanco silently creates DB for missing/0-byte file)
Ruling: API = abrirBanco(caminho, chave, opcoes?: {criar?: boolean}); default opens existing only (fileMustExist, reject 0-byte -> BancoIlegivel); criar:true only for first run (file must not exist). Task 5 creates only when chaves.json absent AND no db file; if chaves.json exists but db missing -> show BancoIlegivel/restore path. — cost if wrong: Task 5 adaptation.
Task 4: minor (deferred): non-SQLite errors (EACCES etc.) all map to BancoIlegivel; newer user_version silently ignored; no CHECK fim>=inicio; Task 5 must verify ?raw SQL bundled in out/main after wiring; Task 13 verify .node loads from app.asar.unpacked
Task 4: fix round 1/5 (1 addressed, 0 open; commits 1e50689..e3655ae)
Task 4: complete (commits f943007..e3655ae, review clean after 1 fix round)
Task 4: minor (deferred): key-leak test vacuous (asserts constant message; should assert cause.message/stack lack hex key); statSync outside try can leak raw ENOENT/EACCES; criar:true over 0-byte file undocumented
Interfaces from T4: abrirBanco(caminho,chave,{criar?}), BancoIlegivel, migrar, type Db. From T3: criarChaves, abrirComSenha, abrirComCodigo, trocarSenha, ArquivoChavesInvalido.
Task 5: impl 5cfc850. Handoffs: Task 12 backup must include chaves.json; use NOME_BANCO/NOME_CHAVES from src/main/config.ts. Manual: npm run dev window unverified (headless).
Task 5: complete (commits e3655ae..5cfc850, review clean, first pass)
Task 5: minor (deferred): no test forcing mid-creation failure in criarAcesso rollback; entrarComCodigo leaves DB open if gravarAtomico throws; missing chaves.json w/ DB present says chaves_invalidas (wording should say restore backup); rollback ignores -wal/-journal; no setWindowOpenHandler/will-navigate guard; window.print prints whole page (needs print stylesheet) and estadoInicial() lacks .catch; autoComplete="new-password" missing
Task 6: impl fac800f. Note: esvaziarVencidos runs in acesso abrirExistente; leaves PDF files on disk (Task 8 consider).
Task 6: complete (commits 5cfc850..fac800f, review clean, first pass)
Task 6: minor (deferred): json_extract on malformed campos_produto would break client list (add json_valid guard — carried into Task 7); esvaziarVencidos silent catch & documentos FK edge; Confirmar lacks focus trap/restore, alertdialog (carried into Task 7 since later destructive uses); diasRestantes can be <=0 if app open past day 90; Ficha flashes "Novo cliente" after create
Task 7: impl e612b8f (spec extract commit b03e057). Implementer admits tests written after code (no RED except json_valid). inicio stored '' when absent (NOT NULL in 001). premio REAL reais.
Task 7: review Approved-with-fixes: Important (1) lerPremio "1.234" parsed as 1,23 reais in FormContrato; (2) darSaidaBeneficiario accepts saida < entrada
Task 7: minor (deferred): inicio '' sentinel (Task 9/14 must go through obterContrato/paraContrato, never raw contratos.inicio; or add 002 nullable migration); no size/typeof guards on IPC strings; criarContrato accepts client in Lixeira; focus lost after cancel (opener unmounted); Esc handler no stopPropagation; leap-year/premio NaN/boundary tests missing at repo level
Task 7: fix round 1/5 (2 addressed, 0 open; commits e612b8f..bb848bc)
Task 7: complete (commits fac800f..bb848bc, review clean after 1 fix round)
Task 7: minor (deferred): premio "1,234.56" US-locale silently 1.23; Number() accepts "0x10"/"1e3"; saida not checked vs hoje
Interfaces from T7 for later tasks: criarContrato(db,d,hoje), obterContrato/paraContrato (use these, never raw contratos.inicio which is '' when absent), listarContratos(db,clienteId,hoje), CAMPOS_PRODUTO in src/shared/produtos.ts; Confirmar component (alertdialog); clientes with campos_produto.placa.
Task 8: impl acf4b20. Concerns: COPYFILE_EXCL direct to final name (crash can leave partial PDF w/o DB row); cotacao_id not filled yet (T10 must link).
Task 8: review 1 -> spec ❌ (symlinks accepted), 3 Important (seguradora uncapped in filename; failed-copy rm may delete pre-existing PDF; symlinks). Fix round 1 dispatched to same implementer. FIX_BASE=acf4b20
Task 8: minor (deferred): abrirPdf guard lexical only (no realpath/.pdf ext check); token set never expires/untested in ipc.ts; nomesNoDiretorio substr UTF-16 vs SQLite code points + ASCII lower(); orphan folder if UPDATE fails; partial PDF after crash (copy straight to final name); no focus mgmt/success msg/loading state in Documentos; no test for reserved names inside subfolder/detalhe
Task 8: fix round 1/5 (4 addressed, 0 open; commits acf4b20..4f53866)
Task 8: complete (commits bb848bc..4f53866, review clean after 1 fix round)
Task 8: minor (deferred): copiarConteudo single fh.write per chunk without short-write loop (size check catches); close error swallowed on success path; stale COPYFILE_EXCL comment above anexarPdf; createReadStream TOCTOU after lstat
Interfaces from T8: anexarPdf(db,raiz,o,io?) / pastaDoCliente / caminhoDoDocumento in src/main/arquivos.ts; repos/documentos.ts; Api: anexarPdf, listarDocumentos, abrirPdf(id), abrirPastaCliente(id), escolherPdf(); RAIZ_CLIENTES in config.ts; src/shared/seguradoras.ts; cotacao_id NOT yet filled by anexarPdf (T10 must add cotacaoId option; cotação docs w/o contrato go in 'Cotações'). Seguradora in filename capped 30 chars.
Ruling (T9): "não renovou aparece em Cancelamentos" is split — T9 only sets situacao_renovacao='nao_renovou' (no new table, no contract cancel); T11 builds the Cancelamentos list from contracts where situacao='cancelado' OR situacao_renovacao='nao_renovou' with tipo label. Cost if wrong: small query change in T11.
Ruling (T9): contracts in renovar must go through obterContrato/paraContrato (T7 note); renovar runs in a transaction, marks old contract situacao_renovacao='renovado', new contract linked via renovado_de, inicio of new must be >= none-required; old stays visible.
Task 9: impl f9c7c6f (BASE 4f53866). Concerns: renovar 4th arg hoje; contarCotacoesParaRetornar counts open cotacoes (T10 may refine); ItemRenovacao gained clienteId; 'renovado' w/o successor stays listed; COR_FAIXA/textoDias duplicated in faixas.ts and Clientes.tsx
Task 9: review 1 -> spec ❌ (touch targets <44px/ fonts <15px), Important: COR_FAIXA/textoDias duplicated; cancel-dialog test doesn't assert recovery path. Fix round 1 dispatched (same implementer; also label 'vencidos sem resposta' -> 'vencidos', ipc hoje guard, TZ pin). FIX_BASE=f9c7c6f
Task 9: minor (deferred): 'renovado' without successor hidden in concluídos with no nudge (consider badge 'falta cadastrar nova vigência'); renovar `nova` not runtime-validated for non-object; contarCotacoesParaRetornar unused _hoje (T10)
Task 9: fix round 1/5 (4 addressed, 0 open; commits f9c7c6f..5bf7cb6)
Task 9: complete (commits 4f53866..5bf7cb6, review clean after 1 fix round)
Task 9: minor (deferred): useHoje TZ test relies on process.env.TZ at runtime (check vitest pool); Início card minHeight untested; Clientes.tsx:121 badge fontSize 13 (<15 rule); ipc listarContratos hoje unguarded
Interfaces from T9: renovacoes.ts (listarRenovaveis, marcarRenovacao, renovar(db,id,nova,hoje), contarInicio, contarCotacoesParaRetornar(db,_hoje) counts open cotacoes of non-deleted clients), guardas.ts exigirHoje, useHoje hook, faixas.ts (COR_FAIXA,textoDias), somarUmAno in dominio.ts. Shell has Início/Renovações wired; 'nao_renovou' items for T11 Cancelamentos.
Ruling (T10): criarCotacao takes `hoje` (like criarContrato); retornarEm defaults to hoje+3 days when omitted; contarCotacoesParaRetornar refined to open cotacoes (nova/enviada/aguardando, client not in Lixeira) with retornar_em <= hoje. anexarPdf gains optional cotacaoId (docs go to 'Cotações' folder, cotacao_id set); fecharCotacao links docs to the new contract by setting documentos.contrato_id (no file moves; files stay in 'Cotações'). Cost if wrong: small query/UI change.
Task 10: impl 71d8488 (BASE 5bf7cb6). Concerns: FormAnexarPdf extracted from DocumentosCliente; FormContrato optional props; modals close on Esc but no Tab trap; added Alterar retorno button
Task 10: review 1 -> spec ❌ (listarCotacoes inconsistent comparator), Important: ordering test circular. Fix round 1 dispatched (same implementer) incl. minors: anexar only on open cotações, aria-labels w/ product, DIAS_RETORNO_PADRAO to shared, Lixeira guard in mudarEtapa/alterarRetorno. FIX_BASE=71d8488
Ruling (T10): attaching PDF to cotação allowed only while open (nova/enviada/aguardando).
Task 10: minor (deferred): modals (Fechar cotação/Anexar PDF) no Tab trap and Esc discards typed contract form; count badge aria-label on span w/o role; FormAnexarPdf for cotação allows any tipo
Task 10: fix round 1/5 (6 addressed, 0 open; commits 71d8488..486aa57)
Task 10: complete (commits 5bf7cb6..486aa57, review clean after 1 fix round)
Task 10: minor (deferred): anexarPdf open-check only at start (no recheck in insert tx); identical aria-labels for two open cotações same client+product; N calls listarDocumentosCotacao per card; anexarPdf doesn't reject Lixeira client (pre-existing)
Interfaces from T10: repos/cotacoes.ts (criarCotacao(db,d,hoje), mudarEtapa, alterarRetorno, fecharCotacao(db,id,contrato,hoje), listarCotacoes(db,hoje)); anexarPdf cotacaoId; FormAnexarPdf.tsx shared; FormContrato optional props (produtoInicial, produtoFixo, enviar, titulo); DIAS_RETORNO_PADRAO/somarDias in shared/dominio.ts.
Ruling (T11): "reativar tira da lista" uses existing reativarContrato (T7); listarCancelados = contracts situacao='cancelado' (tipo 'Cancelado', data=cancelado_em, motivo) UNION ativo contracts with situacao_renovacao='nao_renovou' and no successor (tipo 'Não renovou', data=fim, motivo null); excludes Lixeira clients; ordered most recent date first. Sinistro: only for contracts of non-Lixeira clients; PDFs via anexarPdf tipo 'outro' with new optional sinistroId (folder 'Sinistros', sinistro_id set); historico entries on abrir and each situacao change. Cost if wrong: small query changes.
Task 11: impl 57ebc62 (BASE 486aa57). Concerns: Registrar sinistro only on ficha; marcarRenovacao reused for 'Voltar para renovação' writes no historico; Settings is the only remaining placeholder
Task 11: complete (commits 486aa57..57ebc62, review clean first pass)
Task 11: minor (deferred): aria-label collisions (Cancelamentos Reativar/Voltar; Sinistros li/group; SinistrosContrato labels) for same client+produto; untested: contract both cancelado and nao_renovou appears once, nao_renovou→cancelado→reativado; thin 44px assertions in ficha; EM_ANDAMENTO duplicated in repos/sinistros.ts and Sinistros.tsx; nomeSubpasta/contratoDoSinistro coupling + confusing name; Cancelamentos carregar doesn't clear erro; 'Voltar para renovação' writes no historico
Interfaces from T11: repos/sinistros.ts (abrirSinistro, mudarSituacaoSinistro, listarSinistros, listarSinistrosDoContrato, listarCancelados), anexarPdf sinistroId ('Sinistros' folder, tipo 'outro'), Settings (Configurações) is the only remaining placeholder screen in Shell.
Ruling (T12): data-safety-critical task -> implementer and reviewer on opus. Backup set = dated encrypted DB copy (must be verified encrypted, not plaintext) + dated copy of chaves.json; retention applies to sets; prune only AFTER the new set is verified and never the newest; ultimo local/externo derived from file names in the folders (no extra state file); external folder path saved in config file in Dados (not secret); restore = verify copy opens with current master key, snapshot current state to Backups\antes-da-restauracao-..., close db, atomic replace, app relaunch; before-quit runs backup with 60s guard; PDF mirror adds/updates only, never deletes. Passo 5 (manual gate) is split: automated E2E simulation here + docs/verificacao-backup.md checklist; the REAL Windows gate stays with the user and Task 14 (importer) must not run on real data until the user confirms it.
Task 12: impl 95ac2f9 (BASE 57ebc62). Concerns: REAL Windows gate still open (docs/verificacao-backup.md); restore only reachable when DB opens - no restore from login screen when DB missing/corrupt (manual docs/recuperacao.md); failed-verification copy deleted (conferido==local); config-backup.json caches last external date; e2e tests written after code. VACUUM INTO verified encrypted; db.backup() unusable on encrypted DB.
Task 12: review 1 (opus, adversarial) -> no Critical; spec ❌ (restore unreachable when DB missing/corrupt); Important: Electron error prefix in Configuracoes; external-prune-on-failure ruling untested; verificacao-backup.md §4 false-failure + §2 confusing; auto-backup failures invisible + no rename retry on Windows. Fix round 1 dispatched (same implementer, opus) incl. restore from locked screen, pre-login IPC refusal, future-stamp clamp. FIX_BASE=95ac2f9
Ruling (T12): restore-from-login-screen implemented in T12 fix (password/recovery code → master key → restaurar → relaunch); backup IPC refused before login.
Task 12: minor (deferred): orphan chaves-*.json never pruned; antes-…-2 folders not listed; mirror overwrites changed files in place (consider keeping previous version / refusing smaller-empty overwrite); quit-time backup invisible up to 60s and second-instance does nothing; VACUUM/integrity_check sync on main thread; 12:30 failure not retried same day; byte-copy 'antes' snapshot with -journal; chaves rename ok but DB rename fails leaves orphan chaves
Task 12: fix round 1/5 (6 addressed, 0 open; commits 95ac2f9..e04fc07)
Task 12: complete (commits 57ebc62..e04fc07, review clean after 1 fix round). REAL WINDOWS GATE (docs/verificacao-backup.md) STILL OPEN — Task 14 must not touch real data until the user confirms.
Task 12: minor (deferred): login not serialized with pre-login restore (UI makes unreachable; add 'restaurando' flag); chavesUsaveis vs ArquivoChavesInvalido inconsistent check; corrupt code-wrap only + code typed → chaves replaced by set copy (old password may stop working; snapshot kept); verificacao-backup.md §3 stale 'não copiado' text and missing 'move rassan.db out again' step in repeat-with-code; gravarConfigBackup plain renameSync; brand-new computer shows Primeiro acesso w/o restore link (and creating new access then makes old backups unusable!) — follow-up: restore link on PrimeiroAcesso; post-login restore step-5 failure leaves db null with UI logged in; ultimaFalha in memory only; external failures in auto runs not recorded in ultimaFalha
Interfaces from T12: servicoBackup.ts (estado, listar, fazerAgora, restaurar, listarSemBanco/restaurarSemBanco), backup.ts (executarBackup, verificarCopia, restaurar, agendarBackups, comRetentativa), retencao.ts, Configuracoes.tsx, RestaurarSemBanco.tsx, config-backup.json in Dados, docs/verificacao-backup.md, docs/recuperacao.md.
Ruling (T13): Windows .exe cannot be built/run in this Linux sandbox (needs Windows or CI + native rebuild). T13 delivers: electron-builder config (NSIS, per-user, desktop shortcut, icon .ico generated from logo), build:win GitHub Actions workflow file (committed, NOT pushed/run), `npm run smoke:native` script for Windows to prove the packaged better-sqlite3-multiple-ciphers loads from app.asar.unpacked and opens an encrypted DB (ledger T4 note), automated no-network checks (bundle scan for remote URLs, CSP, no http fetch in src), full-flow test (main-level integration with real DB/files + UI smoke), docs/instalacao.md. Items needing Windows are listed as OPEN in the report.
Task 13: impl 747a551 (BASE e04fc07). Concerns: workflow not pushed/run, Start-Process packaged smoke step untested; SQLCipher module is N-API with win32-x64 prebuild (npmRebuild:false fallback); react/react-dom/@fontsource moved to devDependencies; bloquearRede/setWindowOpenHandler/will-navigate in rede.ts never run in real Electron; no UI smoke of Shell
Task 13: review 1 -> spec ✅, Important: owner-doc Electron smoke command (windowed exe doesn't wait/show output). Fix round 1 dispatched incl. minors (rede.ts file host '' + will-navigate own URL + drop preventDefault; smoke cleanup/strict wrong-key error; instalacao.md honesty lines). FIX_BASE=747a551
Task 13: minor (deferred): CI never launches the real app (smoke loads wrapper from node_modules not app.asar) — add launch smoke after first Windows run; npm test on windows-latest may expose Windows-only test failures
Task 13: fix round 1/5 -> ADDRESSED (eb98efc): smoke recipe Start-Process -Wait, rede.ts file host '' + will-navigate own URL, smoke cleanup/strict wrong-key, instalacao honesty lines. Re-review: Approved.
Task 13: complete (commits 747a551..eb98efc, review clean after 1 fix round)
Deferred minors T13: window-level dragover/drop preventDefault also blocks text drag between inputs (narrow to dataTransfer.types 'Files'); will-navigate applies to every webContents; renderer main.tsx preventDefault untested; workflow asserts exit code only.
Task 14: impl b4dc03d (BASE eb98efc). Concerns: contato placeholder 'Não informado'; data=mtime; seguradora vazia; token uso unico; tela via cartao em Configuracoes. Review dispatched.
Task 14: review 1 -> Approved (spec ✅, no Critical/Important).
Task 14: complete (commits eb98efc..b4dc03d, review clean first pass)
Task 14: minor (deferred): dead 'vistos' in importador.ts; placeholder contact 'Não informado' has no flag/filter and ficha can save it; no cap on client/file count (wrong folder like C:\ hangs main); same/nested/Clientes-root folders not rejected in definirPasta; raw Node error text in falhas; anomalous mtime -> falha; silent attach to lowest-id homonym; Importar.tsx: raw counts, no focus mgmt, no th scope/caption, ignorados uncapped (Thumbs.db); test with '/' name nests dirs on Linux; no test for missing file in dedupe/homonyms/symlink exec.
Final review (opus): no Critical; Needs one fix wave. Important: first-run recovery gap (M1), renovado w/o successor on cancel (M2), importer without fresh backup (M3), PDF mirror overwrites in place (S1).
Ruling (final): one fix wave = M1,M2,M3,S1,S2,S3,S4,S5,S6,S7 (opus implementer, data-safety). S8 (Trocar senha UI) NOT in wave -> relay to user as follow-up idea. FIX_BASE=b4dc03d
Final fix wave: be5f602 (603 tests). Scoped re-review dispatched.
Final fix wave: re-review Approved (minors: fazerAgora clears ultimaFalha before import; chaves copy after DB rename step; no realpath on import folders; same-access restore keeps current password; lerPremio '1500,' ok; misleading test title).
```

## Planos de saúde (área própria)

- Migração 002 (`002_saude.sql`): só `ALTER TABLE beneficiarios ADD COLUMN valor_mensal REAL` (reais, como `contratos.premio`). Sem colunas de reajuste: o aniversário vem do campo `aniversario` do contrato e o próximo é calculado (`proximoAniversario`, 29/02 → 28/02 em ano não bissexto).
- `migrar(db, { antes })`: banco existente (user_version ≥ 1) que precisa atualizar chama `antes(de, para)` fora da transação; `acesso` usa `copiarAntesDaMigracao` (VACUUM INTO + `verificarCopia` + cópia conferida de chaves.json em `Backups\antes-da-migracao-…`). Falha → `CopiaAntesDaMigracaoFalhou` → login devolve `atualizacao_falhou`, banco continua na versão antiga.
- Vida ativa em `hoje`: `entrada <= hoje` (ou sem entrada) e (`saida` vazia ou `saida > hoje`). Saída = hoje já não conta. `vidasAtivas(db, id)` sem hoje mantém a regra antiga (sem saída).
- Mensalidade do plano = soma das mensalidades das vidas ativas; se nenhuma vida ativa tem valor, usa o prêmio do contrato (marcado "prêmio do contrato"); vidas ativas sem valor são contadas e avisadas.
- Lista de planos: contratos de saúde de clientes fora da Lixeira, não cancelados (salvo `incluirCancelados`) e sem sucessor (o contrato renovado sai, a nova vigência entra).
- Renovar plano de saúde move os beneficiários (com entradas, saídas e mensalidades) para a nova vigência (UPDATE contrato_id, histórico nos dois contratos). Sem isso a nova vigência ficaria com 0 vidas.
- Movimento do mês: entradas e saídas com data no mês, de contratos de saúde (ativos e cancelados) de clientes fora da Lixeira; variação = entradas − saídas.
- Faixas do aniversário: até 30 dias destaque, 31–60 aviso (mesmas cores de `COR_FAIXA`). "Ver todos" do Início em saúde abre Planos de saúde com "Próximos 60 dias".
- Ficha: o bloco "Beneficiários e vidas" aparece em todo plano de saúde (antes só no empresarial), mostra até 10 vidas (antes 4), com mensalidade, editar e totais calculados no main (`ContratoFicha.totaisSaude`).

## Registro rápido (já feito ou em aberto)

- Funções únicas no main (`src/main/registro.ts`), cada uma numa transação: `registrarCotacao`, `concluirCotacao` ("Fechou"),
  `registrarRenovacao`/`concluirRenovacao`, `registrarSinistro`, `registrarCancelamento`, `confirmarCancelamento`,
  `desistirCancelamento`, `listarPedidosCancelamento`. PDFs depois da transação: falha num PDF não desfaz o registro e volta em `falhas`.
  Canais no serviço do orçamento (`orcamentoIpc.ts`): recusam antes de entrar, conferem o `hoje` do renderer e só aceitam PDFs
  por código de uso único (gasto só depois de gravar).
- Cotação: criar nunca usa mais a etapa 'nova' (`criarCotacao` grava 'enviada'); os valores do CHECK continuam iguais e 'nova'
  antiga aparece junto em "Em aberto" (nova + enviada + aguardando). Quadro com 3 colunas; filtro `etapa: 'aberta'`.
  "Já fechada"/"Fechou": PDF vai para `<Cliente>/Cotações` e é ligado à cotação e ao contrato (`cotacao_id` + `contrato_id`),
  igual ao que `fecharCotacao` faz com os PDFs da cotação. "Fechou" só exige PDF se a cotação ainda não tem nenhum.
  Contato do cliente novo: com "@" vira e-mail, senão telefone (validados por `criarCliente`).
- Migração 003 (`003_registro.sql`): só `ALTER TABLE contratos ADD COLUMN` (nullable): `cancelamento_solicitado_em`,
  `cancelamento_pedido_motivo`, `renovacao_retornar_em`, `renovacao_nota`. Sem recriar tabela (CHECK de `situacao` intacto).
  Mesma cópia conferida antes da migração da 002 (`antes-da-migracao-v2-para-v3-…`), falha → `atualizacao_falhou`, banco fica na v2.
- Pedido de cancelamento: contrato continua 'ativo'; histórico `cancelamento_solicitado` / `cancelado` / `cancelamento_desistido`.
  `cancelarContrato` (ficha) também limpa um pedido em andamento. Início: seção "Pedidos de cancelamento em andamento" logo
  depois de sinistros.
- Renovação em andamento: anotação e retorno nas colunas novas; com retorno, aparece em Renovações mesmo fora da janela de 60 dias.
  Marcar outra situação (sem contato, não renovou) limpa anotação e retorno. "Renovado" continua só por `renovar` (regra M2).
- Campos novos de `Contrato`/`ItemRenovacao` só aparecem quando preenchidos (objetos antigos iguais aos de antes).

## Relatório mensal em PDF

- `montarRelatorioMensal(db, mes, hoje)` (`src/main/relatorio.ts`) só lê; mês futuro é recusado; mês corrente vai até `hoje` (parcial). Eventos de meses
  anteriores ao período servem só para a situação (ex.: pedido de cancelamento ainda em aberto).
- Linha do seguro = contrato + renovações (`renovado_de`); o bloco mostra a vigência em vigor no fim do período.
- `mudarEtapa` ganhou `hoje` opcional e grava `historico('cotacao','etapa')` para a perda ter data (antes não tinha).
- PDF: janela escondida (`BrowserWindow`, show:false) carrega um HTML temporário dentro de `Relatórios` (CSP `default-src 'none'`, só `data:`), `printToPDF`
  A4 com modelo de cabeçalho/rodapé; o temporário é apagado. O renderer só manda mês, hoje e o nome de um relatório da lista.
