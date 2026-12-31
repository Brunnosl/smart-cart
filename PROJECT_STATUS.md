# Project Status

Última auditoria: 30/12/2026.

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
| Smart Recipes | IMPLEMENTADO LOCALMENTE COM VALIDAÇÃO EXTERNA PENDENTE |
| Administração de receitas | IMPLEMENTADO LOCALMENTE COM VALIDAÇÃO EXTERNA PENDENTE |
| Smart Planner MVP | Parcialmente implementado |
| Smart Pantry | Não implementado |
| Smart Refill | Não implementado |
| Planejamento semanal persistente | Não implementado |
| Compartilhamento colaborativo | Implementado no código; desativado por feature flag |
| Importação estrutural das receitas | CATÁLOGO V1.0 VALIDADO LOCALMENTE; lotes PGlite validados; revisão remota e execução real pendentes |

## Pendências críticas

- **Publicação bloqueada:** Auth exige validação real, e permanecem achados sobre expiração visual, recuperação após recarga e dados locais legíveis no mesmo perfil de navegador.
- A base local de arquivo privado no servidor não migra dados e não elimina o armazenamento local. O usuário escolheu persistência somente no servidor e remoção local apenas após sincronização verificada e confirmação; a implementação completa está pendente.
- Comparar os tipos locais com o schema remoto depois de confirmar e obter acesso ao projeto alvo.
- Validar no ambiente remoto as execuções de importação, o catálogo e as políticas RLS; PGlite não comprova implantação.
- O `.env` e `supabase/config.toml` apontam para o mesmo ref local, mas esse ref não foi confirmado/acessado pelo MCP e a API pública responde 401.
- Confirmar o alvo remoto correto e obter acesso autorizado para validar o projeto `lnaqxiqplmanvcnqkgmp`.
- Obter autorização editorial/licença das fontes antes de aprovar ou publicar o lote.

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

### Atualização local — 30/12/2026

- O JSON estrutural está disponível em `data/imports/Smart_Cart_100_Receitas.json`, com `schema_version` `1.0`, 100 receitas, 824 ingredientes e 488 etapas.
- A fonte declara 116 ocorrências de ingredientes `a gosto`; o arquivo de validação registra a ausência de valores numéricos nesses casos sem inferência ou conversão automática.
- A validação automatizada do lote passou: 100 receitas válidas, zero duplicatas internas, zero avisos do dry-run e nenhuma escrita em banco.
- O lote PGlite importou 99 receitas, manteve a torta de frango existente sem alteração e marcou o lote como 1 receita ignorada. Em reexecução, o lote criou 0 receitas e ignorou as 100; os registros importados permanecem `draft/pending` no teste.
- O catálogo local contém 0 receitas aprovadas/publicadas pelo lote; nenhuma aprovação, publicação, revisão culinária ou confirmação de licença foi estabelecida.
- A prévia administrativa aceita contratos JSON `v1.0` ou `v2` conforme os validadores correspondentes. A prévia v1.0 usa o catálogo real e não consulta o banco.
- A regressão administrativa no navegador passou 2/2 com Supabase mockado e trace desativado; ela não comprova backend, RLS ou persistência real.
- O mapeamento PGlite atribui uma imagem WebP gerada a `SC-R100`; o JSON-fonte bruto permanece byte a byte sem essa alteração.
- O editor permite cadastrar/editar receitas e seus ingredientes, etapas, categorias atribuídas e referências; não há ainda interface administrativa completa de CRUD para o catálogo mestre de categorias/unidades nem tela de histórico de importações e alterações.

- RLS de dados filhos agora limita categorias, ingredientes e etapas à visibilidade da receita pai. RLS do Planner impede inserir ou alterar vínculos para receitas não publicadas/verificadas; `recipe_import_runs.imported_by` é anulável para respeitar `ON DELETE SET NULL`.
- O importador SQL registra lotes executados com nome-base, SHA-256, contagens e avisos, atomicamente com o lote. Execuções `--dry-run` e falhas revertidas não ficam registradas.
- O detalhe distingue preparo/cozimento/tempo total, exibe dicas e oferece modo guiado com conclusão de etapas. O catálogo recebeu atualização responsiva sem criar dados ou métricas fictícias.
- Validação local atual: `npm run typecheck` passou; `npm run lint` passou sem erros (11 avisos preexistentes de Fast Refresh); `npm test` passou 68/68; `npm run test:mobile` passou 78 com 1 ignorado. O smoke test PWA de produção passou 1/1 em preview local e loopback mockado; não valida Supabase remoto.
- `npm run build` passou com URL de loopback e chave fictícia de teste; o chunk cliente maior caiu de 643,13 kB para 244,79 kB (gzip 79,90 kB). Os chunks `vendor-react` e `vendor-supabase` ficaram em 192,93 kB e 204,35 kB; não houve aviso de chunk acima de 500 kB. Isso valida build local, não implantação.
- `npm audit` e `npm audit --omit=dev`: 0 vulnerabilidades após correções não forçadas no lockfile e override compatível `ws: ^8.23.4`. Não foi usada opção `--force`; as 8 ocorrências anteriormente reportadas foram resolvidas no grafo instalado.
- O probe somente de leitura do Supabase retornou HTTP 401 em `/auth/v1/health` e `/auth/v1/settings`; não foi possível validar o remoto, e nenhuma migration foi aplicada.

W2-RCP usa a RPC transacional v4: patches preservam campos omitidos, IDs, precisão e ordens; versões obsoletas são recusadas. Receitas publicadas devem ser arquivadas antes de editar. O editor integra categorias, fontes e referências, prévia, proteção de alterações e recuperação isolada em memória por administrador. A recuperação não sobrevive à recarga ou ao fechamento; resultados incertos não são reenviados automaticamente.

O importador legado aceita schema JSON v2 e rejeita v1. A prévia administrativa adicional aceita o catálogo v1.0 usado pelo lote de 100 receitas. O lote v1.0 preserva status editorial pendente, referências e quantidades `a gosto` sem inferência. `--dry-run` não consulta o banco nem grava dados; lotes PGlite confirmaram idempotência e preservação da receita existente. Sem validação remota, não há evidência de execução real ou publicação.

A PWA usa uma página offline genérica e não armazena navegações no service worker. Dez testes do worker e o teste offline em preview de produção passaram; cache HTTP e bfcache ainda precisam de validação específica.

## Autenticação obrigatória — evidências locais

As contagens abaixo são registros históricos de execuções anteriores e não substituem uma validação completa deste checkpoint.

- Guard compartilhado verifica a sessão antes de montar rotas privadas e prepara dados por conta; login, cadastro e recuperação foram exercitados com Supabase simulado.
- QA: 19 testes de Auth passaram; Planner passou em 3 testes com React de desenvolvimento e 3 com React de produção. Mobile: 62 passaram e 1 teste específico de produção foi ignorado.
- Após corrigir o fallback offline e a sincronização dos testes, a suíte completa de produção passou com 62 aprovados e 1 ignorado, incluindo o teste PWA. A execução anterior teve 58 aprovados e 4 falhas de instrumentação exclusiva de desenvolvimento.
- `npm test`: 53 passaram, incluindo PGlite e o upgrade da migration. Typecheck e lint passaram, com 11 avisos de Fast Refresh. O build passou com configuração Supabase local fictícia.
- Esses testes não comprovam login, confirmação de e-mail, recuperação, RLS ou concorrência real em Supabase. Dados legados, backups e Planner continuam legíveis por quem acessa o mesmo perfil de navegador.

## Pendências e limitações

- **IMPLEMENTADO COM VALIDAÇÃO EXTERNA PENDENTE:** concorrência real, Auth/RLS em Supabase local e aplicação de migrations. Há runner opt-in para PostgreSQL Docker descartável, não executado por falta de Docker.
- **BLOQUEADO POR DEPENDÊNCIA EXTERNA:** revisão culinária/licença, confirmação do projeto remoto correto e credencial autorizada.
- **PENDENTE:** E2E com backend real, deployment de migrations e integração remota do Planner; a execução mobile e as regressões do handoff usam Supabase mockado.
- **PENDENTE:** backlog de banco e QA em `AGENT_TASKS.md`, inclusive auditoria de importação, tipos e políticas do Planner. A Fase 1 não está integralmente concluída.
- A revisão local identificou uma policy histórica excessivamente ampla para filhos de receitas; uma migration posterior restringe a leitura pela visibilidade da receita pai e PGlite cobre a correção. A migration não foi aplicada no projeto alvo, cujo estado permanece desconhecido.
- Deadlocks ainda são possíveis entre gravações diretas e RPCs. Não há retry automático de criação incerta; após conflito, preservar o rascunho e verificar a versão.

## Ambiente remoto

O projeto candidato autorizado para auditoria somente de leitura é `echwsmckksceinluxcyl` (`smart-cart`, `ACTIVE_HEALTHY`, PostgreSQL 17.12). A auditoria encontrou 9 tabelas públicas, todas com RLS habilitada, 16 migrations remotas e nenhuma tabela Smart Recipes. O conteúdo das 16 migrations-base remotas corresponde às locais, mas os identificadores de versão diferem. Não executar `db push` antes de reconciliar o histórico por conteúdo e revisar os privilégios existentes.

O `.env` local e `supabase/config.toml` ainda apontam para `lnaqxiqplmanvcnqkgmp`; o endpoint de produção não foi alterado. O probe anterior retornou HTTP 401 e o acesso autenticado a essa referência foi negado. A causa definitiva permanece sem confirmação. Não foram alteradas variáveis da Vercel nem consultados logs autenticados; a hipótese de configuração ausente/incompatível não está comprovada.

Foram encontrados grants amplos de `anon` em tabelas Spaces existentes, `TRUNCATE` para `authenticated` e grants padrão amplos em novos objetos. Três migrations locais preparam o hardening de privilégios, a auditoria de transições editoriais e a consistência do importador. Elas ainda não foram aplicadas. Nenhum backup, reparo do histórico, migration, importação, escrita ou alteração remota foi feito.

### Preparação local — revisão atual

- `tests/database.test.mjs`, `tests/catalog-batch.test.mjs` e `tests/recipe-handoff.test.mjs`: 9/9 passaram após atualizar os casos de aprovação/arquivamento para a RPC `admin_transition_recipe`.
- A revisão administrativa usa a RPC de transição com verificação de papel e token de edição; atualizações diretas de status foram removidas dos casos de teste. Os mocks Playwright passaram a exercitar a RPC e a suíte mobile completa passou.
- As três migrations novas permanecem locais e pendentes de ensaio em PostgreSQL/Supabase real. PGlite confirmou reexecução das três migrations sem erro, mas não substitui ensaio remoto.
- `npm run test:mobile`: 78 passaram e 1 teste foi ignorado por exigir o modo de preview de produção. O teste PWA específico passou 1/1 em preview local; ambos usam fixtures locais e não comprovam login/RLS em backend real.
- `npm audit` (completo e `--omit=dev`) passou com 0 vulnerabilidades. A execução GitHub Actions `52031949997` falhou em 27/12/2026 por `npm audit`; a execução `52853037946` permanecia na fila quando consultada. As correções estão apenas no worktree local, não foram enviadas ao GitHub.
- Nenhum acesso remoto de escrita, importação, backup, deployment, commit ou push foi realizado.

