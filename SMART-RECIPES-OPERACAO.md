# Runbook local e implantação futura de Smart Recipes

O projeto `echwsmckksceinluxcyl`, identificado como `smart-cart`, `ACTIVE_HEALTHY` e PostgreSQL 17.12, foi confirmado pelo usuário como candidato para auditoria e preparação. A autorização atual é somente leitura no remoto; nenhuma migration, reparo do histórico, importação, backup ou alteração de dados remotos foi executada.

O `.env` local e `supabase/config.toml` continuam apontando para `lnaqxiqplmanvcnqkgmp`. Não os altere para apontar ao candidato sem autorização específica. O endpoint do frontend permanece inalterado; a divergência e o HTTP 401 do endpoint configurado ainda requerem acesso autorizado para confirmar credenciais, ambiente Vercel e logs de deployment.

A auditoria read-only encontrou 9 tabelas públicas com RLS habilitada e 16 migrations remotas. O conteúdo SQL das 16 migrations remotas corresponde às 16 migrations-base locais, mas seus `version`/identificadores diferem dos prefixos locais. Existem 30 migrations locais anteriores e três migrations novas ainda não aplicadas. Não executar `supabase db push`: primeiro preparar e revisar o alinhamento de histórico com `migration repair`, depois de backup e autorização explícita. Não foram encontradas tabelas Smart Recipes no projeto candidato.

O mapeamento de histórico read-only é:

| Versão registrada remotamente | Migration local cujo conteúdo corresponde |
|---|---|
| `20261009003544` | `20260508001933_97f1c426-ea49-4e69-acaa-c000726f5e3f.sql` |
| `20261009003549` | `20260508001947_071940b6-41b8-497b-a070-7d84e0abe3d2.sql` |
| `20261009003554` | `20260707004952_23295f3a-4c57-4ec4-be6a-a30ad2cef349.sql` |
| `20261009003559` | `20260708004223_40e1284d-502a-4537-b2ad-6a8ae88888a4.sql` |
| `20261009003604` | `20260709002333_a0e3f4d2-8edd-44e8-a626-a3b2f50a561b.sql` |
| `20261009003608` | `20260709002503_9b920d9d-abe6-4881-ba86-1a59451e53b0.sql` |
| `20261009003613` | `20260710000851_59eee7b2-f889-4620-825d-42ba6e956426.sql` |
| `20261009003618` | `20260801194552_8d1072c6-73b5-4fd9-8665-bf3239cb7274.sql` |
| `20261009003622` | `20260803001802_aafc5fd7-ed80-479d-af63-65e986cf2e05.sql` |
| `20261009003637` | `20260803001837_66c226b3-1146-4ea4-ab8a-8d11fb4c52b2.sql` |
| `20261009003642` | `20260803002507_ac237a76-44a7-4ad9-8127-df404be499f8.sql` |
| `20261009003648` | `20260803002627_b2c7485e-85db-42d9-8a3c-6bdd7f5e06cd.sql` |
| `20261009003653` | `20260804004043_72848ac9-e1b7-4860-8f90-7f553cdf58bb.sql` |
| `20261009003658` | `20260804005547_ad1f84f1-9332-45ec-aa94-e77d09d5770d.sql` |
| `20261009003703` | `20260926230000_require_invitation_to_join.sql` |
| `20261009003714` | `20261003231700_production_security.sql` |

As 17 migrations locais posteriores ao baseline remoto, na ordem local, são:

1. `20261226180000_smart_recipes_mvp.sql`
2. `20261226190000_smart_planner_mvp.sql`
3. `20261226200000_recipe_import_audit.sql`
4. `20261226210000_atomic_recipe_drafts.sql`
5. `20261226214700_versioned_recipe_drafts.sql`
6. `20261226220800_recipe_editorial_references.sql`
7. `20261226223000_recipe_import_source_times.sql`
8. `20261226223100_recipe_child_edit_tokens.sql`
9. `20261226223200_recipe_draft_v4.sql`
10. `20261226223300_private_snapshot_archive.sql`
11. `20261230180000_recipe_child_visibility.sql`
12. `20261230183000_recipe_data_integrity.sql`
13. `20261230190000_catalog_batch_import.sql`
14. `20261230200000_space_recipe_generations.sql`
15. `20261230210000_api_privilege_hardening.sql`
16. `20261230211000_recipe_review_transitions.sql`
17. `20261230212000_recipe_import_consistency.sql`

A auditoria de privilégios encontrou grants amplos de `anon` em tabelas Spaces existentes (incluindo `TRUNCATE`) e grants de `TRUNCATE` para `authenticated`; grants padrão de `postgres` e `supabase_admin` também permitem privilégios amplos a `anon` em novos objetos. A migration local `20261230210000_api_privilege_hardening.sql` prepara a revogação/limitação desses privilégios. As migrations `20261230211000_recipe_review_transitions.sql` e `20261230212000_recipe_import_consistency.sql` preparam auditoria e transições editoriais e endurecem a validação do importador. Nenhuma delas foi aplicada remotamente.

### Sequência requerida antes de qualquer implantação

1. Obter acesso autorizado às configurações e logs do projeto Vercel e confirmar, sem divulgar valores, se `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` estão definidas e correspondem ao projeto aprovado. Obter também uma credencial administrativa de uso temporário pelo canal seguro apropriado; não a registrar no repositório.
2. Confirmar no Dashboard o backup/PITR do candidato e o horário UTC do ponto de recuperação. Fazer export privado fora do repositório/OneDrive e ensaiar restauração em projeto isolado; registrar hashes e contagens sem incluir conteúdo sensível.
3. Após backup, gerar novamente o diff de schema e histórico, reconciliar os 16 IDs por conteúdo, validar as 14 migrations locais posteriores mais as três novas (17 no total) em ambiente isolado, e inspecionar RLS/grants resultantes. A contagem exata deve ser recalculada antes da execução caso as migrations locais mudem.
4. Apresentar o plano final, diff de schema, comandos de `migration repair` e aplicação, backup verificado e plano de rollback. Solicitar autorização explícita antes de reparar o histórico ou aplicar qualquer migration. Importação remota precisa de autorização separada.
5. Após autorização, aplicar em janela controlada, conferir RLS/grants e contagens, importar apenas rascunhos idempotentes e verificar as contagens diretamente no banco. Não publicar receitas pendentes de validação culinária/licença.

Rollback de schema não é uma operação automática segura: preparar migration compensatória aditiva, reverter primeiro a aplicação se necessário e preservar dados novos. Restauração PITR sobre produção requer aprovação separada, pois pode apagar gravações posteriores ao ponto restaurado.

## Backup e recuperação

1. Confirmar no Dashboard a política de backup disponível e registrar a hora UTC do ponto de recuperação. Se necessário, exportar roles, schema e dados pelo CLI conforme o guia oficial. Guardar os arquivos em armazenamento privado e testar a restauração em um banco isolado. Incluir backup separado de arquivos do Storage quando pertinente. [Backups do Supabase](https://supabase.com/docs/guides/platform/backups)
2. Ensaiar a migration e o lote no ambiente isolado e conferir contagens, publicação, RLS, lista compartilhada e sincronização. Após autorização explícita, aplicar a migration em produção e executar os testes de fumaça antes da ativação no aplicativo.
3. Em caso de falha após a implantação, reverter primeiro a versão do aplicativo e preservar os registros gerados. Exportar os dados novos e identificar escritas posteriores ao ponto de recuperação antes de considerar restauração. Restaurar preferencialmente em projeto isolado para inspeção e recuperação seletiva. Uma restauração sobre produção exige aprovação específica, pois pode substituir alterações recentes.

## Ensaio do catálogo

O lote local está em `data/imports/Smart_Cart_100_Receitas.json` com `schema_version: "1.0"` e 100 receitas. A validação automatizada passou com 824 ingredientes, 488 etapas, 116 ocorrências `a gosto`, 0 duplicatas internas e 0 avisos, sem conexão ou escrita no banco.

No PGlite, o lote inseriu 99 receitas e ignorou a torta de frango já existente; uma reexecução criou 0 receitas e ignorou 100. Todos os registros testados permaneceram `draft/pending`, com 0 receitas aprovadas ou publicadas. O lote não estabelece revisão culinária nem permissão de licença.

A prévia administrativa aceita o catálogo v1.0 ou o contrato v2. Os 42 testes Playwright administrativos passaram com Supabase mockado. Isso valida o comportamento do cliente, não o backend remoto, RLS ou persistência.

O mapeamento PGlite associa apenas `SC-R100` à imagem WebP gerada `/images/recipes/arroz-doce-cremoso.webp`. O arquivo JSON-fonte não foi alterado.

A migration local do MVP inclui a assinatura ampliada de `search_recipes`, com filtros e leitura do histórico particular. Essa versão pressupõe que a migration do MVP ainda esteja pendente no ambiente de destino. Se a auditoria encontrar a assinatura anterior em produção, preparar uma migration incremental e revisar os grants antes de publicar o cliente.

Para rollback da interface de descoberta, reverter a versão do aplicativo junto com a assinatura da função caso a versão anterior dependa dela. Preservar as tabelas de favoritos e visualizações e conferir as políticas de acesso após a reversão.

O formato de entrada é versionado em `scripts/recipe-import-v2.schema.json` e exige `"schema_version": 2`, tempos explícitos de preparo e cozimento e estimativa de origem. A versão 1 é rejeitada; zero significa tempo conhecido, não inferido. Execute `node scripts/prepare-recipe-import.mjs <arquivo> --dry-run` para validar sem gerar SQL ou gravar. A simulação não consulta duplicidades já persistidas.

Para preparar relatório de duplicidades, execute `node scripts/prepare-recipe-import.mjs <arquivo> --dry-run --report-sql`. O JSON contém `query` e `params`; em conexão editorial autorizada, vincule os parâmetros sem interpolação e execute a consulta dentro de `BEGIN TRANSACTION READ ONLY`, seguido de `COMMIT` ou `ROLLBACK`. O comando não se conecta automaticamente. A consulta aceita até 1.000 receitas, respeita RLS e produz apenas um snapshot: resultados são condicionais à visibilidade completa e não reservam registros.

Sem `--dry-run`, o gerador escreve SQL transacional em stdout para revisão independente; ele não se conecta ao banco. O lote cria somente rascunhos pendentes, informa registros ignorados por `NOTICE` e grava no mesmo commit uma linha de auditoria em `recipe_import_runs`, com apenas o nome-base do arquivo, SHA-256, contagens e avisos. A auditoria de uma importação que falha também sofre rollback; execuções de validação e relatórios `--dry-run` não são gravadas. As fixtures são sintéticas e usadas somente em PGlite. Não presumir compatibilidade entre o catálogo v1.0 e o formato legado v2 sem validação específica.

Para testar concorrência real em ambiente descartável, disponibilize previamente a imagem local `postgres:16` e execute `node scripts/test-postgres-concurrency.mjs --disposable-docker`. O runner não baixa imagens, não aceita endpoint Docker externo e não usa um banco existente. Ele pressupõe que o socket local não encaminhe a outro daemon; não o utilize se isso não for conhecido. Docker não estava disponível neste host, portanto os testes reais não foram executados. Em caso de interrupção antes de receber o ID do contêiner, confira manualmente o recurso criado antes de qualquer limpeza.

Nenhuma destas etapas autoriza aplicação remota ou publicação.

## Validação local atual — 30/12/2026

- Dry-run do catálogo: 100/100 receitas válidas, 824 ingredientes, 488 etapas, 116 ocorrências `a gosto`, sem duplicatas internas ou avisos. A consulta não verifica duplicatas remotas.
- PGlite: 99 receitas inseridas, uma duplicata do seed da torta de frango ignorada; repetição insere zero e classifica os 99 registros como já importados. Todas ficam como rascunhos pendentes. Não é uma importação Supabase.
- Testes: `npm test` 68/68; `npm run test:mobile` 78 aprovados e 1 ignorado por depender de preview de produção; smoke PWA em preview local 1/1; `npm run typecheck` passou; `npm run lint` passou com 11 avisos preexistentes.
- Build: `npm run build` passou com valores Supabase de loopback/fictícios para validação; maior chunk cliente 244,79 kB (gzip 79,90 kB). Não configura nem valida produção.
- Dependências: `npm audit` e `npm audit --omit=dev` reportam zero vulnerabilidades após `npm audit fix` sem `--force` e override compatível `ws: ^8.23.4`.
- GitHub Actions: a execução `52031949997` falhou em `npm audit` em 27/12/2026; `52853037946` ainda estava na fila na última consulta. Correções não foram enviadas. Logs Vercel continuam inacessíveis nesta sessão; nenhuma causa das falhas de deployment foi confirmada.
- Não houve conexão de escrita, backup remoto, reparo do histórico, migration, importação, mudança de endpoint, alteração Vercel, deployment, commit ou push. Nenhum teste aqui comprova comportamento com backend real.
