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
- Importador: schema v2, validação, relatório parametrizado somente leitura, transação e testes de fixture disponíveis; arquivo original e auditoria de execução pendentes.
- Autenticação obrigatória: requisito prioritário de publicação; Auth real e RLS aguardam validação, e há achados pendentes sobre expiração, recovery e dados locais.
- Armazenamento privado: o usuário escolheu persistência somente no servidor. Existe base local de arquivo com RLS, mas migração verificada, confirmação de limpeza e operação server-only ainda precisam ser implementadas.
- PWA: política offline alterada para página genérica sem cache de navegações privadas; requer nova validação em preview de produção.
- Backlog de banco e QA continua na Fase 1; não declarar a fase concluída até resolver seus requisitos obrigatórios.
- Nenhuma migration remota, deploy, commit ou push autorizado.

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

