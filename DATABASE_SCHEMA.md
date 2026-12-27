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
- `recipe_import_runs`: auditoria prevista para importações; a gravação pelo importador ainda não está implementada.

### Escrita editorial local

- `recipes.edit_token` muda em atualizações da receita e em alterações de ingredientes, etapas, categorias e referências. A movimentação entre receitas invalida os dois tokens.
- `save_recipe_draft_v4` exige admin e CAS para edição, usa `SECURITY DEFINER` com `search_path` restrito e grava atomicamente. Patches omissos preservam valores; `null` limpa campos anuláveis. Arrays de filhos representam conjuntos completos; posição é explícita e IDs existentes preservam campos omitidos.
- Quantidades explícitas devem ser exatas em `numeric(14,3)`. Colisões de nome canônico diferente são recusadas, sem reescrever o catálogo compartilhado. Receitas publicadas devem ser arquivadas antes de editar.
- As RPCs v2/v3 permanecem por compatibilidade e mantêm sua normalização anterior. As migrations locais não foram aplicadas remotamente.
- `recipes.estimated_total_minutes` e `time_note` preservam dados informados pela fonte, separados de preparo e cozimento; não há backfill inferido.
- Locks dos pais em movimentações usam ordem UUID. Escritas diretas de filhos ainda podem formar deadlocks com RPCs; abortos exigem nova transação, releitura e resolução de conflito, sem reenvio automático de resultado incerto. Concorrência real ainda não foi executada neste host.
- O backfill de fontes em `20261226220800_recipe_editorial_references.sql` pode recriar referência removida se o arquivo for reaplicado manualmente. Não reaplicá-lo como operação de rotina; revisar histórico e dados antes de implantação.

## Smart Planner

- `user_shopping_preferences`
- `meal_plans`
- `meal_plan_items`
- `pantry_items`

Todas as tabelas novas devem ser validadas com RLS e testes PGlite antes de uso em produção.

