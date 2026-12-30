# Database Schema

## Schema principal

- `profiles`: perfil e avatar.
- `user_data`: lista, histórico, frequência, mercados e orçamento sincronizados.
- `private_snapshot_archives` e `private_snapshot_archive_usage`: base local para arquivo privado reversível e controle de cota; RLS restringe leitura ao proprietário. `archive_private_snapshot` e `delete_private_snapshot` derivam o owner de `auth.uid()` e verificam owner e geração esperados. O arquivo aceita UTF-16LE codificado em base64, até 256 KiB por snapshot; a cota é de 100 snapshots ou 16 MiB codificados por usuário. Exclusão explícita exige conteúdo esperado e incrementa a geração. O upgrade recompõe contadores e revoga RPCs intermediárias sem apagar snapshots; chamadas antigas em andamento exigem quiescência operacional. Não há migração de dados ou interface de confirmação implementada, e nenhuma migration foi aplicada remotamente.
- `spaces`, `space_members`, `space_items`: colaboração.
- `space_messages`, `space_item_comments`, `space_presence`: comunicação e presença.
- `space_invites`: convites.

## Smart Recipes

- `cuisines`
- `recipe_categories`
- `measurement_units`
- `ingredients`
- `ingredient_aliases`
- `recipe_sources`
- `recipe_references`: fontes editoriais adicionais, com localizador, nota e ordem.
- `recipes`
- `recipe_category_links`
- `recipe_ingredients`
- `recipe_steps`
- `product_packages`
- `recipe_favorites`
- `recipe_views`
- `recipe_catalog_batches`, `recipe_catalog_batch_items`, `recipe_catalog_reviews`: estrutura local do lote v1.0, rastreabilidade de itens e revisão administrativa.
- `recipe_import_runs`: auditoria de importações executadas. O SQL gerado grava nome-base, hash SHA-256, contagens e avisos na mesma transação do lote; validações `--dry-run` não são gravadas e uma falha transacional também reverte a auditoria. `imported_by` é anulável para preservar o registro se o usuário for removido.

### Escrita editorial local

- `recipes.edit_token` muda em atualizações da receita e em alterações de ingredientes, etapas, categorias e referências. A movimentação entre receitas invalida os dois tokens.
- `save_recipe_draft_v4` exige admin e CAS para edição, usa `SECURITY DEFINER` com `search_path` restrito e grava atomicamente. Patches omissos preservam valores; `null` limpa campos anuláveis. Arrays de filhos representam conjuntos completos; posição é explícita e IDs existentes preservam campos omitidos.
- Quantidades explícitas devem ser exatas em `numeric(14,3)`. Colisões de nome canônico diferente são recusadas, sem reescrever o catálogo compartilhado. Receitas publicadas devem ser arquivadas antes de editar.
- As RPCs v2/v3 permanecem por compatibilidade e mantêm sua normalização anterior. As migrations locais não foram aplicadas remotamente.
- `recipes.estimated_total_minutes` e `time_note` preservam dados informados pela fonte, separados de preparo e cozimento; não há backfill inferido.
- Leituras de `recipe_category_links`, `recipe_ingredients` e `recipe_steps` seguem a visibilidade da receita pai: publicada e verificada, criada pelo usuário ou acessível a administrador.
- Locks dos pais em movimentações usam ordem UUID. Escritas diretas de filhos ainda podem formar deadlocks com RPCs; abortos exigem nova transação, releitura e resolução de conflito, sem reenvio automático de resultado incerto. Concorrência real ainda não foi executada neste host.
- O backfill de fontes em `20261226220800_recipe_editorial_references.sql` pode recriar referência removida se o arquivo for reaplicado manualmente. Não reaplicá-lo como operação de rotina; revisar histórico e dados antes de implantação.

### Lote editorial v1.0 — evidência local

- `data/imports/Smart_Cart_100_Receitas.json` declara `schema_version: "1.0"` e contém 100 receitas, 824 ingredientes e 488 etapas.
- No PGlite, a importação inseriu 99 receitas e ignorou a torta de frango já existente; a reexecução criou 0 e ignorou 100.
- Todos os registros de lote testados permanecem `draft/pending`; nenhuma receita foi aprovada ou publicada pelo lote.
- O lote contém 116 ocorrências `a gosto`, representadas sem quantidade numérica e sujeitas a confirmação.
- Apenas `SC-R100` recebe o mapeamento local para `/images/recipes/arroz-doce-cremoso.webp`; o JSON-fonte não é alterado.
- A revisão culinária e a permissão de uso/licença das fontes não estão estabelecidas.
- Estas conclusões vêm de PGlite e prévias locais; não comprovam o schema ou o estado de um Supabase remoto.

## Smart Planner

- `user_shopping_preferences`
- `meal_plans`
- `meal_plan_items`
- `pantry_items`

A política de escrita de `meal_plan_items` exige que a receita vinculada esteja publicada e verificada. As policies e migrations locais foram exercitadas em PGlite; isso não comprova o estado ou comportamento do Supabase remoto.

Todas as tabelas novas devem ser validadas com RLS e testes PGlite antes de uso em produção.

