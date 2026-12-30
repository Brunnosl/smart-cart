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
- Autenticação obrigatória: requisito prioritário de publicação; Auth real e RLS aguardam validação, e há achados pendentes sobre expiração, recovery e dados locais.
- Armazenamento privado: o usuário escolheu persistência somente no servidor. Existe base local de arquivo com RLS, mas migração verificada, confirmação de limpeza e operação server-only ainda precisam ser implementadas.
- PWA: política offline e fallback genérico passaram por validação local em preview; rotas de receitas e Planner não são disponibilizadas offline.
- Backlog de banco e QA continua parcialmente aberto na Fase 1; não declarar a fase concluída até resolver os requisitos obrigatórios.
- Typecheck, lint, 67 testes Node/PGlite, 78 testes mobile de desenvolvimento e build local passaram. O preview local passou 72 e ignorou 7 cenários de Spaces deliberadamente desativados; Supabase real e deployment seguem pendentes.
- O chunk cliente principal caiu de 643,13 kB para 244,79 kB após separar React e Supabase em chunks próprios; não há chunk cliente acima de 500 kB.
- Nenhuma migration remota, backup, importação, deploy, commit ou push foi realizado nesta etapa. O alvo configurado `lnaqxiqplmanvcnqkgmp` não pôde ser confirmado/acessado; o projeto separado acessível `echwsmckksceinluxcyl` não substitui esse alvo.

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

