# Roadmap

## Fase 1 — Smart Recipes

1. Corrigir tipos e isolamento por conta.
2. Completar administração e fluxo editorial.
3. Validar importação idempotente.
4. Melhorar catálogo e integração com listas.
5. Executar testes unitários, banco, mobile e build.
6. Preparar implantação remota sem aplicar.

### Acompanhamento local

- Isolamento do Planner: testes de página com Auth simulado aprovados; Supabase local indisponível neste host.
- Administração: RPC v4, CAS, categorias, referências, prévia e recuperação em memória implementados; concorrência real e Supabase local ainda não validados.
- Pendentes de administração: telas de histórico de importações/alterações e CRUD completo dos catálogos mestres de categorias/unidades.
- Importador: o JSON v1.0 de 100 receitas está disponível em `data/imports/Smart_Cart_100_Receitas.json`; dry-run passou, o PGlite importou 99/ignora 1 e reexecução criou 0/ignorou 100. Prévia v1.0/v2 disponível localmente; revisão culinária, licença e ambiente remoto continuam pendentes.
- Revisão administrativa: aprovação/arquivamento passam pela RPC `admin_transition_recipe`, que verifica papel administrativo e token otimista, registra transições e impede alteração direta dos campos de status. PGlite e os testes Playwright administrativos passaram após atualizar os mocks da RPC.
- Banco candidato: auditoria read-only de `echwsmckksceinluxcyl` encontrou 9 tabelas públicas com RLS e 16 migrations remotas. Os conteúdos correspondem às 16 migrations-base locais, mas os IDs de versão diferem. Três migrations novas locais ainda não foram aplicadas; não executar `db push` antes do plano de reconciliação, backup, ensaio isolado e autorização explícita.
- Hardening local: a migration `20261230210000_api_privilege_hardening.sql` prepara restrições de grants; `20261230211000_recipe_review_transitions.sql` adiciona trilha de auditoria e transições editoriais; `20261230212000_recipe_import_consistency.sql` endurece validações/idempotência e preserva indicadores de compra. A validação PGlite focada passou 9/9; isso não comprova integração remota.
- Vercel/endpoint: `.env` e `supabase/config.toml` permanecem no ref antigo `lnaqxiqplmanvcnqkgmp`; o HTTP 401 ainda não tem causa confirmada. Nenhuma variável de produção, endpoint, deployment ou dado remoto foi alterado.
- Dependências: `npm audit` e `npm audit --omit=dev` agora passam com zero vulnerabilidades após correções não forçadas no lockfile e override `ws: ^8.23.4`. O run GitHub Actions `52031949997` falhou em `npm audit`; `52853037946` permanecia na fila. Nenhuma alteração local foi enviada para GitHub.
- Autenticação obrigatória: requisito prioritário de publicação; Auth real e RLS aguardam validação, e há achados pendentes sobre expiração, recovery e dados locais.
- Armazenamento privado: o usuário escolheu persistência somente no servidor. Existe base local de arquivo com RLS, mas migração verificada, confirmação de limpeza e operação server-only ainda precisam ser implementadas.
- PWA: política offline e fallback genérico passaram por validação local em preview; rotas de receitas e Planner não são disponibilizadas offline.
- Backlog de banco e QA continua parcialmente aberto na Fase 1; não declarar a fase concluída até resolver os requisitos obrigatórios.
- Validação local atual: typecheck passou, lint passou com 11 avisos preexistentes, `npm test` 68/68 e `npm run test:mobile` 78 aprovados/1 ignorado. O smoke PWA do build em preview local passou 1/1; não usa Supabase real. Build de produção local passou.
- O chunk cliente principal caiu de 643,13 kB para 244,79 kB após separar React e Supabase em chunks próprios; não há chunk cliente acima de 500 kB.
- Nenhuma migration remota, reparo do histórico, backup, importação, deploy, commit ou push foi realizado nesta etapa. O projeto `echwsmckksceinluxcyl` está autorizado somente como candidato para auditoria e preparação; sua adoção como endpoint de produção exige autorização específica.

## Fase 2 — Smart Planner

- Persistência de preferências e cardápios.
- Orçamento com preços conhecidos.
- Integração com despensa.
- Modelos de compras persistentes.

## Fase 3 — Smart Pantry

- Cadastro de estoque.
- Validade e consumo.
- Sugestões de receita.
- Reposição.

## Fase 4 — Planejamento semanal

- Calendário semanal persistente.
- Reaproveitamento seguro.
- Consolidação de ingredientes.
- Estimativa de custo.

## Fase 5 — Preparação para lançamento

- Segurança.
- Performance.
- Acessibilidade.
- Testes E2E.
- Documentação operacional.
- Implantação remota autorizada.

