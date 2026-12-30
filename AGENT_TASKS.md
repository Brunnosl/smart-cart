# Agent Task Board

Worktree state at start: `main` has uncommitted work across 39 files. Do not reset, clean, stash, commit, or create implementation worktrees until a safe committed base is agreed. VS Code agents can be opened in parallel for read-only audits; editing sessions share this workspace unless explicitly isolated.

| ID | Agente | Descrição | Arquivos/escopo | Dependências | Status | Evidência / aceitação |
|---|---|---|---|---|---|---|
| RELEASE-AUTH | 02 Frontend & UX, 06 QA & Automation, Security Engineer | Exigir sessão para rotas privadas e validar login, cadastro, recuperação, sessão, autorização e isolamento | Auth, rotas, sincronização, PWA e testes | Supabase local ou homologação autorizada; correções de segurança | IMPLEMENTADO COM VALIDAÇÃO EXTERNA E CORREÇÕES PENDENTES — BLOQUEIA PUBLICAÇÃO | Guard e fluxos testados com mocks; revisão identificou pendências de expiração, recovery e dados locais; Auth real, SMTP e RLS não foram comprovados |
| RELEASE-PRIVATE-STORAGE | 01 Backend & Database, 06 QA & Automation | Preparar persistência exclusiva no servidor, migração verificada e remoção local somente com confirmação | Snapshot privado, listas, Planner, RLS e testes | Migração autorizada, reconciliação e sincronização seguras | PENDENTE — BLOQUEIA PUBLICAÇÃO | Migration local cria arquivo privado e recuperação explícita de cota; aplicativo ainda armazena dados localmente, não migra nem remove backups |
| W1-BE | 01 Backend & Database | Auditar tipos, migrations, constraints, RLS e cobertura PGlite | `src/integrations/supabase/types.ts`, `supabase/migrations/*`, `tests/database.test.mjs` (read-only audit) | Nenhuma | CONCLUÍDA | Agent task `a48e1d0e-1d73-4f04-bbcc-c7357b4a4995`; findings abaixo |
| W1-SEC | 05 Security | Auditar isolamento, auth, RLS e permissões administrativas | Auth, storage, Recipes/Planner RLS (read-only audit) | Nenhuma | CONCLUÍDA | Agent task `698fa4ab-c7a9-40b5-ace8-8ce66c1bd225`; achado Planner corrigido |
| W1-QA | 06 QA & Automation | Auditar suíte, mobile, build e lacunas Fase 1 | `tests/*`, scripts, Playwright/Vite (read-only audit) | Nenhuma | CONCLUÍDA | Agent task `5b0c1ee0-3123-44ef-be7d-a4590a9996aa`; findings abaixo |
| W1-DOC | 00 Tech Lead (coordenação) | Criar documentação base e perfis de agentes | Docs raiz, `.github/copilot-instructions.md`, `.github/agents/*` | Baseline atual | CONCLUÍDA | Arquivos criados localmente; validação de frontmatter passou |
| W2-RCP | 03 Smart Recipes | Completar cadastro/edição editorial e importador validado | Recipes admin/lib/importer | Contratos backend e auditoria | IMPLEMENTADO LOCALMENTE COM VALIDAÇÃO EXTERNA PENDENTE | RPC v4, editor, prévia v1.0/v2 e lote PGlite testados localmente; revisão culinária/licença e ambiente remoto pendentes |
| W2-PLN | 04 Smart Planner | Tratar catálogo insuficiente, filtros, unidades e duplicidade | Planner algorithm/UI/tests | Contratos Smart Recipes | PENDENTE | Sem receita incompatível; cálculo de quantidade comercial correto |
| W2-DB | 01 Backend & Database | Resolver achados de schema/tipos e validar políticas em PGlite | Tipos/migrations/tests DB | W1-BE, W1-SEC | PARCIALMENTE RESOLVIDA LOCALMENTE | Migrações aditivas cobrem visibilidade de filhos, escrita do Planner e nullable de auditoria; tipos e testes locais atualizados. Supabase remoto ainda não verificado. |
| W2-ISO | 05 Security | Corrigir isolamento de sessão do Smart Planner entre usuários e convidados | `src/routes/planejador.tsx`, `src/lib/smart-planner.ts`, `tests/regressions.test.mjs` | W1-SEC | CONCLUÍDA | Escopo por owner, descarte de sessão e regressões A/logout/B/guest/resposta tardia |
| W2-SEC | 05 Security | Revisão independente da correção de isolamento de sessão do Planner | `src/routes/planejador.tsx`, `src/lib/smart-planner.ts`, regressões | W2-ISO | CONCLUÍDA | Agent task `e3b7cd90-b58c-4826-acba-cbb3b1f3a53f`; nenhum achado residual |
| W2-QA-PLN | 06 QA & Automation | Testar página real e trocas de sessão do Planner | `tests/planner-integration.*` | W2-ISO | CONCLUÍDA LOCALMENTE | 3/3 desenvolvimento e 3/3 produção React, Supabase simulado; StrictMode corrigido |
| W2-RCP-ATOMIC | 01 Backend & Database | Preservar dados editoriais e rejeitar edições obsoletas | RPC v4, cliente, PGlite | W2-RCP | IMPLEMENTADO COM VALIDAÇÃO EXTERNA PENDENTE | Rollback, tokens, precisão e movimentação testados em PGlite; sessões concorrentes reais não executadas |
| W2-UX | 02 Frontend & UX | Prévia, feedback e proteção de alterações | Admin de receitas | W2-RCP-ATOMIC | CONCLUÍDA E VALIDADA LOCALMENTE | Recuperação por owner em memória, respostas tardias, validação e falhas incertas cobertas no Playwright |
| W2-PWA | 08 DevOps & Performance | Validar offline e atualizar service worker | `public/sw.js`, testes PWA | Build local | CONCLUÍDA E VALIDADA LOCALMENTE | Seis testes do worker e teste offline no preview de produção aprovados |
| W2-IMPORT | 03 Smart Recipes | Validar e simular importação v1.0/v2 | Scripts/schema/fixtures/PGlite | W2-RCP | IMPLEMENTADA LOCALMENTE COM VALIDAÇÃO EXTERNA PENDENTE | Dry-run v1.0 passou com 100 receitas/824 ingredientes/488 etapas/116 a gosto; PGlite: 99 inseridas/1 ignorada, reexecução 0/100 ignoradas; 0 publicadas |
| W2-CONC | 06 QA & Automation | Preparar teste PostgreSQL de duas sessões | `scripts/test-postgres-concurrency.mjs` | W2-RCP-ATOMIC | BLOQUEADA POR DEPENDÊNCIA EXTERNA | Runner opt-in e testes de guardas aprovados; Docker indisponível, concorrência real não executada |
| W3-QA | 06 QA & Automation | Testar fluxo Smart Recipes/Planner e regressões mobile | Unit, PGlite, Playwright | W2-RCP, W2-PLN, W2-DB | VALIDADA LOCALMENTE; BACKEND REAL PENDENTE | 67 testes Node/PGlite, 78 mobile em desenvolvimento e 72 preview de produção passaram; 1/7 ignorados respectivamente por depender de build de produção/flag Spaces; Supabase real não exercitado |
| W3-SEC | security-review | Revisar correções de isolamento e editor | Planner, admin, RPC, RLS e importador | W2-RCP | CONCLUÍDA E VALIDADA LOCALMENTE | Revisão independente focada sem vulnerabilidades concretas; Supabase local e concorrência real não exercitados |
| W3-INT | 00 Tech Lead | Integrar e validar execução local | Projeto todo | W3-QA, W3-SEC | VALIDADA LOCALMENTE; EXTERNO PENDENTE | Typecheck, lint, Node/PGlite, mobile e build passaram; maior chunk reduziu a 244,79 kB. Sem commit/push, migrations remotas, importação, E2E com backend real ou deployment |

## Backlog de auditoria — manter na Fase 1

### Backend / banco

- ~~RLS de `meal_plan_items` precisa impedir novos vínculos a receitas não publicadas/verificadas.~~ Corrigido localmente em `20261230183000_recipe_data_integrity.sql`; PGlite testa inserção e alteração.
- ~~`recipe_import_runs.imported_by NOT NULL` conflita com `ON DELETE SET NULL`.~~ Coluna anulável em nova migration local para manter auditoria após exclusão da conta.
- Grants SQL para operações administrativas não correspondem às políticas RLS `FOR ALL`.
- Políticas são criadas sem guarda contra repetição; `recipe_views_recent_idx` também não usa `IF NOT EXISTS`.
- ~~Tipos ausentes para `ingredient_aliases` e `recipe_import_runs`; relacionamentos de FK estão incompletos.~~ Entradas e relações usadas pelo schema local foram atualizadas em `types.ts`; validar novamente após tipos remotos serem obtidos.
- Testes PGlite cobrem a visibilidade de filhos de receitas, escrita do Planner e logging do importador; reaplicação das migrations originais ainda não é coberta.

### Smart Recipes / QA

- Persistência de filhos do rascunho não era transacional e erros de delete eram ignorados — mitigado localmente em W2-RCP pela RPC atômica; manter no backlog até validação remota autorizada.
- Edição de receita publicada a rebaixava para rascunho — RPC v2 exige arquivamento antes de editar; manter em acompanhamento para validação editorial.
- O lote v1.0 `Smart_Cart_100_Receitas.json` foi validado localmente; PGlite importou 99, ignorou 1 na primeira execução e zero na reexecução. Os 100 registros testados permaneceram draft/pending. A revisão culinária, licenças e execução remota não foram realizadas.
- E2E de administração com Supabase simulado foi adicionado; faltam E2E de importação e fluxo completo com backend local real.
- Playwright não usa projetos de navegador/dispositivo nomeados; WebKit é selecionável por configuração de ambiente. A suíte atual passou (22) e pulou o teste PWA que requer build de produção.
- PWA offline não inclui rotas de receitas ou Planner.
- `npm audit` após reparo não forçado de `tar` (8.2.1 → 8.2.3): 7 vulnerabilidades de desenvolvimento (5 moderadas, 2 altas); `npm audit --omit=dev`: 0. A cadeia de `@capacitor/assets` não tem correção indicada; `glob`/`minimatch` permanecem reportados e não foram alterados por override ou atualização forçada.
- O backfill de referências da migration `20261226220800_recipe_editorial_references.sql` pode recriar uma referência removida em reaplicação manual; revisar antes de qualquer implantação.
- O administrador ainda não dispõe de telas dedicadas para histórico de importações/alterações nem CRUD completo dos catálogos mestres de categorias/unidades; o editor de receita e a prévia de lote não substituem esses fluxos.

### Smart Planner

- Estilos e experiência informados não influenciam seleção do catálogo.
- Desconto de estoque não considera unidades e compatibilidade quantitativa.
- Persistência real de planos/preferências no Supabase, orçamento e integração com despensa continuam na fase autorizada seguinte.

## Limitações conhecidas

- O alvo configurado `lnaqxiqplmanvcnqkgmp` não pôde ser confirmado/acessado: probe público local retornou 401 e o MCP autenticado informou `permission denied`. O projeto separado acessível `echwsmckksceinluxcyl`, identificado como `smart-cart`, está em `ACTIVE_HEALTHY`, mas não é o alvo configurado e não expõe no schema público as tabelas de receitas ou Planner além das 16 migrations baselines visíveis.
- Nenhum backup, migration, importação ou alteração remota foi realizado neste checkpoint.

- Modelos disponíveis variam conforme assinatura/política; o catálogo do seletor não está exposto nesta sessão e nenhum modelo foi fixado.
- VS Code `1.151.1` está instalado, mas `code --list-extensions --show-versions` não listou `GitHub.copilot` nem `GitHub.copilot-chat`; a descoberta/seleção destes perfis na UI não pôde ser verificada neste host.
- Worktrees existem via Git, mas não são seguros para tarefas de edição enquanto mudanças não commitadas não estiverem num baseline validado.
- `gh copilot` não está instalado; isso não impede os agentes customizados do VS Code.
- A disponibilidade de delegação customizada dentro do VS Code depende da configuração do harness e do recurso de subagentes habilitado.
- Nenhum deploy, push ou alteração remota está autorizado por esta configuração.

