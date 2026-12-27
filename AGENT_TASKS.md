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
| W2-RCP | 03 Smart Recipes | Completar cadastro/edição editorial e importador validado | Recipes admin/lib/importer | Contratos backend e auditoria | IMPLEMENTADO COM VALIDAÇÃO EXTERNA PENDENTE | RPC v4, editor, categorias, referências e importador v2 testados localmente; documento original e auditoria de importação pendentes |
| W2-PLN | 04 Smart Planner | Tratar catálogo insuficiente, filtros, unidades e duplicidade | Planner algorithm/UI/tests | Contratos Smart Recipes | PENDENTE | Sem receita incompatível; cálculo de quantidade comercial correto |
| W2-DB | 01 Backend & Database | Resolver achados de schema/tipos e validar políticas em PGlite | Tipos/migrations/tests DB | W1-BE, W1-SEC | PENDENTE | Typecheck e isolamento RLS aprovados |
| W2-ISO | 05 Security | Corrigir isolamento de sessão do Smart Planner entre usuários e convidados | `src/routes/planejador.tsx`, `src/lib/smart-planner.ts`, `tests/regressions.test.mjs` | W1-SEC | CONCLUÍDA | Escopo por owner, descarte de sessão e regressões A/logout/B/guest/resposta tardia |
| W2-SEC | 05 Security | Revisão independente da correção de isolamento de sessão do Planner | `src/routes/planejador.tsx`, `src/lib/smart-planner.ts`, regressões | W2-ISO | CONCLUÍDA | Agent task `e3b7cd90-b58c-4826-acba-cbb3b1f3a53f`; nenhum achado residual |
| W2-QA-PLN | 06 QA & Automation | Testar página real e trocas de sessão do Planner | `tests/planner-integration.*` | W2-ISO | CONCLUÍDA LOCALMENTE | 3/3 desenvolvimento e 3/3 produção React, Supabase simulado; StrictMode corrigido |
| W2-RCP-ATOMIC | 01 Backend & Database | Preservar dados editoriais e rejeitar edições obsoletas | RPC v4, cliente, PGlite | W2-RCP | IMPLEMENTADO COM VALIDAÇÃO EXTERNA PENDENTE | Rollback, tokens, precisão e movimentação testados em PGlite; sessões concorrentes reais não executadas |
| W2-UX | 02 Frontend & UX | Prévia, feedback e proteção de alterações | Admin de receitas | W2-RCP-ATOMIC | CONCLUÍDA E VALIDADA LOCALMENTE | Recuperação por owner em memória, respostas tardias, validação e falhas incertas cobertas no Playwright |
| W2-PWA | 08 DevOps & Performance | Validar offline e atualizar service worker | `public/sw.js`, testes PWA | Build local | CONCLUÍDA E VALIDADA LOCALMENTE | Seis testes do worker e teste offline no preview de produção aprovados |
| W2-IMPORT | 03 Smart Recipes | Validar e simular importação v2 | Scripts/schema/fixtures/PGlite | W2-RCP | IMPLEMENTADA COM VALIDAÇÃO EXTERNA PENDENTE | SQL transacional e SELECT parametrizado somente leitura testados; original e auditoria pendentes |
| W2-CONC | 06 QA & Automation | Preparar teste PostgreSQL de duas sessões | `scripts/test-postgres-concurrency.mjs` | W2-RCP-ATOMIC | BLOQUEADA POR DEPENDÊNCIA EXTERNA | Runner opt-in e testes de guardas aprovados; Docker indisponível, concorrência real não executada |
| W3-QA | 06 QA & Automation | Testar fluxo Smart Recipes/Planner e regressões mobile | Unit, PGlite, Playwright | W2-RCP, W2-PLN, W2-DB | PENDENTE | Testes aprovados sem alterar expectativa indevidamente |
| W3-SEC | security-review | Revisar correções de isolamento e editor | Planner, admin, RPC, RLS e importador | W2-RCP | CONCLUÍDA E VALIDADA LOCALMENTE | Revisão independente focada sem vulnerabilidades concretas; Supabase local e concorrência real não exercitados |
| W3-INT | 00 Tech Lead | Integrar e validar execução local | Projeto todo | W3-QA, W3-SEC | IMPLEMENTADA COM VALIDAÇÃO EXTERNA PENDENTE | Typecheck, lint, 45 testes Node/PGlite, build, 62 Playwright e 7 produção aprovados; exclusões e limites documentados |

## Backlog de auditoria — manter na Fase 1

### Backend / banco

- RLS de `meal_plan_items` precisa impedir novos vínculos a receitas não publicadas/verificadas.
- `recipe_import_runs.imported_by NOT NULL` conflita com `ON DELETE SET NULL`.
- Grants SQL para operações administrativas não correspondem às políticas RLS `FOR ALL`.
- Políticas são criadas sem guarda contra repetição; `recipe_views_recent_idx` também não usa `IF NOT EXISTS`.
- Tipos ausentes para `ingredient_aliases` e `recipe_import_runs`; relacionamentos de FK estão incompletos.
- Testes PGlite ainda não cobrem adequadamente RLS do Planner/auditoria nem reaplicação das migrations.

### Smart Recipes / QA

- Persistência de filhos do rascunho não era transacional e erros de delete eram ignorados — mitigado localmente em W2-RCP pela RPC atômica; manter no backlog até validação remota autorizada.
- Edição de receita publicada a rebaixava para rascunho — RPC v2 exige arquivamento antes de editar; manter em acompanhamento para validação editorial.
- Importador ainda não registra execução em `recipe_import_runs`; PDF/JSON fonte está pendente e integração com essa fonte não foi executada.
- E2E de administração com Supabase simulado foi adicionado; faltam E2E de importação e fluxo completo com backend local real.
- Playwright não usa projetos de navegador/dispositivo nomeados; WebKit é selecionável por configuração de ambiente. A suíte atual passou (22) e pulou o teste PWA que requer build de produção.
- PWA offline não inclui rotas de receitas ou Planner.
- Vite atualizado localmente para 7.3.8 e `cross-spawn` para 7.1.2. Último audit completo: 0 críticos, 12 altos e 15 moderados; `--omit=dev`: 0 críticos, 8 altos e 2 moderados. Avaliar advisories restantes sem atualização forçada.
- O backfill de referências da migration `20261226220800_recipe_editorial_references.sql` pode recriar uma referência removida em reaplicação manual; revisar antes de qualquer implantação.

### Smart Planner

- Estilos e experiência informados não influenciam seleção do catálogo.
- Desconto de estoque não considera unidades e compatibilidade quantitativa.
- Persistência real de planos/preferências no Supabase, orçamento e integração com despensa continuam na fase autorizada seguinte.

## Limitações conhecidas

- Modelos disponíveis variam conforme assinatura/política; o catálogo do seletor não está exposto nesta sessão e nenhum modelo foi fixado.
- VS Code `1.151.1` está instalado, mas `code --list-extensions --show-versions` não listou `GitHub.copilot` nem `GitHub.copilot-chat`; a descoberta/seleção destes perfis na UI não pôde ser verificada neste host.
- Worktrees existem via Git, mas não são seguros para tarefas de edição enquanto mudanças não commitadas não estiverem num baseline validado.
- `gh copilot` não está instalado; isso não impede os agentes customizados do VS Code.
- A disponibilidade de delegação customizada dentro do VS Code depende da configuração do harness e do recurso de subagentes habilitado.
- Nenhum deploy, push ou alteração remota está autorizado por esta configuração.

