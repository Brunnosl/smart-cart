# Project Status

Última auditoria: 26/12/2026.

## Estado geral

O aplicativo possui uma base funcional de lista de compras, Modo Mercado, histórico, sincronização, catálogo de receitas e assistente local de planejamento.

## Status por módulo

| Módulo | Estado |
|---|---|
| Autenticação obrigatória | IMPLEMENTADA COM CORREÇÕES E VALIDAÇÃO EXTERNA PENDENTES — PUBLICAÇÃO BLOQUEADA |
| Dados privados no navegador compartilhado | PENDENTE — BACKUPS AINDA LEGÍVEIS NO MESMO PERFIL |
| Lista de compras | Concluído com validação contínua |
| Modo Mercado | Concluído |
| Histórico e preços | Parcialmente implementado |
| Smart Recipes | IMPLEMENTADO COM VALIDAÇÃO EXTERNA PENDENTE |
| Administração de receitas | IMPLEMENTADO COM VALIDAÇÃO EXTERNA PENDENTE |
| Smart Planner MVP | Parcialmente implementado |
| Smart Pantry | Não implementado |
| Smart Refill | Não implementado |
| Planejamento semanal persistente | Não implementado |
| Compartilhamento colaborativo | Implementado no código; desativado por feature flag |
| Importação estrutural das receitas | IMPLEMENTADA COM VALIDAÇÃO EXTERNA PENDENTE; documento original indisponível |

## Pendências críticas

- **Publicação bloqueada:** Auth exige validação real, e permanecem achados sobre expiração visual, recuperação após recarga e dados locais legíveis no mesmo perfil de navegador.
- A base local de arquivo privado no servidor não migra dados e não elimina o armazenamento local. O usuário escolheu persistência somente no servidor e remoção local apenas após sincronização verificada e confirmação; a implementação completa está pendente.
- Regerar ou atualizar tipos do Supabase.
- Registrar execuções de importação em `recipe_import_runs`.
- Validar catálogo e RLS no ambiente remoto.
- Atualizar configuração de URL/projeto Supabase inconsistentes.
- Dispor de PDF/JSON das 100 receitas e credencial remota do projeto correto.

## Correção de segurança concluída localmente

O Planner espera a inicialização do Auth, remonta o estado por owner (incluindo guest), mantém escopo de sessão que impede leituras/escritas após descarte e cancela buscas e detalhes de receitas ao trocar de sessão. O escopo é recriado corretamente na remontagem de efeitos do React StrictMode. A revisão independente não encontrou vulnerabilidades residuais.

## Validação local da correção

- Testes Playwright da página real com fronteira Supabase simulada: 3/3 em React de desenvolvimento e 3/3 em React de produção. Cobrem A → logout → B → guest → retorno de A, descarte de respostas tardias e recusa de leitura/escrita no escopo anterior.
- Limitação: não usam Auth ou RLS de um Supabase local real; Docker/Supabase CLI não estavam disponíveis neste host.
- `npm test`: 45 aprovados, incluindo PGlite e simulação de importação em transação somente leitura.
- `npm run typecheck`, `npm run lint` e `npm run build`: aprovados; lint com 11 avisos de Fast Refresh preexistentes e build com avisos de bundle.
- Playwright mobile em execução isolada: 62 aprovados e 1 ignorado por exigir produção. Planner: 3/3 em desenvolvimento e 3/3 com React de produção, com Supabase simulado.
- Preview de produção: 7 aprovados e 1 ignorado por depender da moldura de desenvolvimento; o teste PWA offline passou. A primeira tentativa não encontrou testes por causa do seletor de caminho; a execução com seletor corrigido passou.

## Fase 1 em andamento

W2-RCP usa a RPC transacional v4: patches preservam campos omitidos, IDs, precisão e ordens; versões obsoletas são recusadas. Receitas publicadas devem ser arquivadas antes de editar. O editor integra categorias, fontes e referências, prévia, proteção de alterações e recuperação isolada em memória por administrador. A recuperação não sobrevive à recarga ou ao fechamento; resultados incertos não são reenviados automaticamente.

O importador aceita schema JSON v2 e rejeita v1 explicitamente. Valida tempos separados, referências e precisão; gera SQL transacional idempotente para rascunhos pendentes. `--dry-run` não consulta o banco; `--dry-run --report-sql` prepara consulta parametrizada somente leitura, cuja execução depende de conexão autorizada e visibilidade RLS. A auditoria ainda não é gravada. Fixtures foram usadas apenas no PGlite; o lote original não foi disponibilizado.

A PWA usa uma página offline genérica e não armazena navegações no service worker. Dez testes do worker e o teste offline em preview de produção passaram; cache HTTP e bfcache ainda precisam de validação específica.

## Autenticação obrigatória — evidências locais

- Guard compartilhado verifica a sessão antes de montar rotas privadas e prepara dados por conta; login, cadastro e recuperação foram exercitados com Supabase simulado.
- QA: 19 testes de Auth passaram; Planner passou em 3 testes com React de desenvolvimento e 3 com React de produção. Mobile: 62 passaram e 1 teste específico de produção foi ignorado.
- Após corrigir o fallback offline e a sincronização dos testes, a suíte completa de produção passou com 62 aprovados e 1 ignorado, incluindo o teste PWA. A execução anterior teve 58 aprovados e 4 falhas de instrumentação exclusiva de desenvolvimento.
- `npm test`: 53 passaram, incluindo PGlite e o upgrade da migration. Typecheck e lint passaram, com 11 avisos de Fast Refresh. O build passou com configuração Supabase local fictícia.
- Esses testes não comprovam login, confirmação de e-mail, recuperação, RLS ou concorrência real em Supabase. Dados legados, backups e Planner continuam legíveis por quem acessa o mesmo perfil de navegador.

## Pendências e limitações

- **IMPLEMENTADO COM VALIDAÇÃO EXTERNA PENDENTE:** concorrência real, Auth/RLS em Supabase local e aplicação de migrations. Há runner opt-in para PostgreSQL Docker descartável, não executado por falta de Docker.
- **BLOQUEADO POR DEPENDÊNCIA EXTERNA:** documento original das 100 receitas e revisão do ambiente remoto correto.
- **PENDENTE:** backlog de banco e QA em `AGENT_TASKS.md`, inclusive auditoria de importação, tipos e políticas do Planner. A Fase 1 não está integralmente concluída.
- A revisão independente final não encontrou vulnerabilidades concretas nas áreas revisadas; isso não substitui testes reais de concorrência e ambiente remoto.
- Deadlocks ainda são possíveis entre gravações diretas e RPCs. Não há retry automático de criação incerta; após conflito, preservar o rascunho e verificar a versão.

## Ambiente remoto

Não foram aplicadas alterações remotas nesta fase. O projeto configurado pelo CLI não corresponde ao projeto informado pelos arquivos `.env`, e o ambiente remoto não pôde ser validado com as credenciais públicas disponíveis.

