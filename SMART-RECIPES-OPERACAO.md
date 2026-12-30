# Runbook local e implantação futura de Smart Recipes

O projeto alvo indicado pelo repositório `supabase/config.toml` e pelo `.env` local é `lnaqxiqplmanvcnqkgmp`. Uma API pública local desse alvo respondeu 401 no probe e o MCP autenticado informou `permission denied` para essa referência. Portanto, a confirmação de acesso ao alvo está bloqueada; não inferir implantação ou schema remoto desse projeto.

Um projeto separado acessível pelo MCP é `echwsmckksceinluxcyl`, identificado como `smart-cart` e `ACTIVE_HEALTHY`. Ele não é o alvo configurado e contém apenas 16 migrations baselines visíveis, sem tabelas públicas de receitas ou Planner. Não usar esse projeto como substituto de `lnaqxiqplmanvcnqkgmp`.

Nenhum backup, migration, importação ou alteração remota foi executado. Após obter acesso autorizado ao alvo correto, conferir o histórico de migrations, objetos e funções, dependências em `auth.users`, políticas de `space_items` e publicação Realtime antes de agendar a implantação.

## Backup e recuperação

1. Confirmar no Dashboard a política de backup disponível e registrar a hora UTC do ponto de recuperação. Se necessário, exportar roles, schema e dados pelo CLI conforme o guia oficial. Guardar os arquivos em armazenamento privado e testar a restauração em um banco isolado. Incluir backup separado de arquivos do Storage quando pertinente. [Backups do Supabase](https://supabase.com/docs/guides/platform/backups)
2. Ensaiar a migration e o lote no ambiente isolado e conferir contagens, publicação, RLS, lista compartilhada e sincronização. Após autorização explícita, aplicar a migration em produção e executar os testes de fumaça antes da ativação no aplicativo.
3. Em caso de falha após a implantação, reverter primeiro a versão do aplicativo e preservar os registros gerados. Exportar os dados novos e identificar escritas posteriores ao ponto de recuperação antes de considerar restauração. Restaurar preferencialmente em projeto isolado para inspeção e recuperação seletiva. Uma restauração sobre produção exige aprovação específica, pois pode substituir alterações recentes.

## Ensaio do catálogo

O lote local está em `data/imports/Smart_Cart_100_Receitas.json` com `schema_version: "1.0"` e 100 receitas. A validação automatizada passou com 824 ingredientes, 488 etapas, 116 ocorrências `a gosto`, 0 duplicatas internas e 0 avisos, sem conexão ou escrita no banco.

No PGlite, o lote inseriu 99 receitas e ignorou a torta de frango já existente; uma reexecução criou 0 receitas e ignorou 100. Todos os registros testados permaneceram `draft/pending`, com 0 receitas aprovadas ou publicadas. O lote não estabelece revisão culinária nem permissão de licença.

A prévia administrativa aceita o catálogo v1.0 ou o contrato v2. A regressão administrativa no navegador passou 2/2 apenas com Supabase mockado e trace desativado; ela não valida backend remoto.

O mapeamento PGlite associa apenas `SC-R100` à imagem WebP gerada `/images/recipes/arroz-doce-cremoso.webp`. O arquivo JSON-fonte não foi alterado.

A migration local do MVP inclui a assinatura ampliada de `search_recipes`, com filtros e leitura do histórico particular. Essa versão pressupõe que a migration do MVP ainda esteja pendente no ambiente de destino. Se a auditoria encontrar a assinatura anterior em produção, preparar uma migration incremental e revisar os grants antes de publicar o cliente.

Para rollback da interface de descoberta, reverter a versão do aplicativo junto com a assinatura da função caso a versão anterior dependa dela. Preservar as tabelas de favoritos e visualizações e conferir as políticas de acesso após a reversão.

O formato de entrada é versionado em `scripts/recipe-import-v2.schema.json` e exige `"schema_version": 2`, tempos explícitos de preparo e cozimento e estimativa de origem. A versão 1 é rejeitada; zero significa tempo conhecido, não inferido. Execute `node scripts/prepare-recipe-import.mjs <arquivo> --dry-run` para validar sem gerar SQL ou gravar. A simulação não consulta duplicidades já persistidas.

Para preparar relatório de duplicidades, execute `node scripts/prepare-recipe-import.mjs <arquivo> --dry-run --report-sql`. O JSON contém `query` e `params`; em conexão editorial autorizada, vincule os parâmetros sem interpolação e execute a consulta dentro de `BEGIN TRANSACTION READ ONLY`, seguido de `COMMIT` ou `ROLLBACK`. O comando não se conecta automaticamente. A consulta aceita até 1.000 receitas, respeita RLS e produz apenas um snapshot: resultados são condicionais à visibilidade completa e não reservam registros.

Sem `--dry-run`, o gerador escreve SQL transacional em stdout para revisão independente; ele não se conecta ao banco. O lote cria somente rascunhos pendentes, informa registros ignorados por `NOTICE` e grava no mesmo commit uma linha de auditoria em `recipe_import_runs`, com apenas o nome-base do arquivo, SHA-256, contagens e avisos. A auditoria de uma importação que falha também sofre rollback; execuções de validação e relatórios `--dry-run` não são gravadas. As fixtures são sintéticas e usadas somente em PGlite. Não presumir compatibilidade entre o catálogo v1.0 e o formato legado v2 sem validação específica.

Para testar concorrência real em ambiente descartável, disponibilize previamente a imagem local `postgres:16` e execute `node scripts/test-postgres-concurrency.mjs --disposable-docker`. O runner não baixa imagens, não aceita endpoint Docker externo e não usa um banco existente. Ele pressupõe que o socket local não encaminhe a outro daemon; não o utilize se isso não for conhecido. Docker não estava disponível neste host, portanto os testes reais não foram executados. Em caso de interrupção antes de receber o ID do contêiner, confira manualmente o recurso criado antes de qualquer limpeza.

Nenhuma destas etapas autoriza aplicação remota ou publicação.
