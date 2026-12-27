# Development Log

## Autenticação obrigatória e dados locais — em andamento

- Auditoria local identificou rotas privadas acessíveis sem autenticação. Um provedor compartilhado, bloqueio central e preparação isolada por conta estão em integração; a autorização dos dados continua dependendo de RLS.
- Dados locais sem proprietário são arquivados sem associação automática. A importação desses dados deve depender de revisão e confirmação explícita; ainda não existe interface de recuperação.
- O service worker armazena recursos estáticos e uma página offline genérica, sem guardar respostas de navegação. O fallback foi corrigido para respostas redirecionadas no preview de produção; 10 testes do worker e o teste PWA focado passaram.
- QA executou 19 testes Auth simulados, 3 testes Planner em cada modo React e 62 testes mobile; 1 caso mobile específico de produção foi ignorado. A primeira suíte de produção teve 58 aprovados, 4 falhas de sincronização dos testes e 1 ignorado; após a correção, a suíte completa passou com 62 aprovados e 1 ignorado.
- Revisão independente apontou expiração visual dependente de estado local, sessão de recovery após recarga e backups legíveis no mesmo perfil de navegador; também registrou limitações no callback nativo e no convite desativado. Esses achados não foram declarados resolvidos.
- O usuário escolheu preparar persistência somente no servidor. A migration local `20261226223300_private_snapshot_archive.sql` cria arquivo isolado por RLS, RPCs com owner esperado e geração, cotas e recuperação de capacidade por exclusão explícita. PGlite testou isolamento, limites, rollback, idempotência enquanto o arquivo existe e rejeição de gerações obsoletas; concorrência real não foi executada.
- A migration é apenas uma fundação: não há interface de migração ou confirmação, nenhuma chave local foi removida e as listas e o Planner continuam usando armazenamento local. O armazenamento exclusivo no servidor e a verificação antes de qualquer limpeza permanecem pendentes.
- Revisão posterior identificou possível incompatibilidade se uma versão intermediária da migration fosse aplicada. O upgrade local recompõe contadores sem apagar snapshots, preserva a geração e revoga acesso às assinaturas antigas; PGlite simulou o esquema anterior e a reaplicação. O deploy futuro requer transação e ausência de chamadas antigas em andamento.
- Validação consolidada parcial: 53 testes Node/PGlite, typecheck e lint passaram (11 avisos preexistentes); build de produção passou com endpoint Supabase local fictício. Testes Auth usaram mocks.
- Não houve alteração remota, deploy, commit ou push. Auth real, SMTP, confirmação, recuperação e RLS dependem de validação em ambiente autorizado.

## 26/12/2026

- Auditoria da Fase 0 concluída.
- TypeScript, lint, build e 24 testes foram executados.
- Acesso remoto via CLI autenticado foi testado.
- Nenhum projeto correspondente ao alvo `lnaqxiqplmanvcnqkgmp` apareceu na sessão CLI.
- Nenhuma migration foi aplicada em produção.
- Foi identificado conflito entre a URL `echwsmckksceinluxcyl` e o novo projeto `lnaqxiqplmanvcnqkgmp`.
- A implementação local da Fase 1 foi autorizada.
- Planejador isolado por conta no armazenamento local.
- Tipos locais ampliados para Smart Recipes e Planner.
- Escape hatch `as any` removido do módulo de receitas.
- Painel administrativo passou a suportar rascunhos e edição básica.
- Importador ganhou modo `--dry-run` e unidades culinárias.
- Migration aditiva de auditoria de importação criada.
- 25 testes automatizados aprovaram.
- 22 testes mobile Playwright aprovaram e 1 exigiu ambiente PWA offline específico.
- O build de produção aprovou.
- O backend remoto não pôde ser validado: HTTP 401 no projeto configurado e alvo ausente na sessão CLI.
- Foram criados nove perfis `.agent.md` compatíveis com o formato documentado pelo VS Code e `.github/copilot-instructions.md`.
- Três subagentes reais executaram auditorias independentes de backend, segurança e QA em paralelo, sem editar arquivos.
- Achado de segurança: o Planner mantinha estado React após troca de conta; a correção adiciona espera por Auth, remount keyed por owner, escopo de sessão e descarte/cancelamento de respostas tardias.
- Testes de regressão de sessão contemplam mudança entre contas, logout, guest e resposta assíncrona atrasada.
- Revisão independente da correção (agent task `e3b7cd90-b58c-4826-acba-cbb3b1f3a53f`): nenhum achado de segurança residual; registrada a limitação de que os testes cobrem helpers/guards, não uma montagem React com Auth real ou chamadas Supabase reais.
- Validação final local: `npm test` (26/26), `npm run typecheck`, `npm run lint` (0 erros; 11 avisos preexistentes) e `npm run build` aprovados.
- `npm run test:mobile`: 22 testes aprovados e 1 teste PWA ignorado por exigir build/preview de produção.
- Backlog de banco e QA permanece na Fase 1; nenhuma alteração remota, commit ou push foi realizada.
- Roadmap retomado em W2-RCP: `save_recipe_draft` agora grava receita e filhos em uma transação, com autorização administrativa no servidor; serviço e tipos Supabase usam a RPC.
- Teste PGlite cobre criação consistente, rollback integral diante de unidade inválida e recusa de usuário não-admin. `npm test` voltou a passar (26/26), assim como typecheck e build; lint sem erros e com os mesmos 11 avisos preexistentes.
- A constatação original sobre gravação não atômica permanece registrada no backlog como mitigada localmente, aguardando validação remota autorizada.
- QA montou a página real do Planner com Supabase simulado: 3 falhas iniciais sob StrictMode revelaram escopo descartado no replay dos efeitos. A correção cria escopo por ciclo e cancela também detalhes; 3/3 testes passaram em desenvolvimento e 3/3 com React de produção. A revisão independente não retornou achados.
- Backend adicionou migration local `20261226214700_versioned_recipe_drafts.sql`: token de edição, preservação de IDs/metadados e bloqueio de escrita obsoleta. A revisão de segurança não retornou achados; QA apontou lacunas de transações simultâneas reais e rollback durante etapas.
- Frontend adicionou prévia, proteção contra descarte e feedback no admin; relatou 4 testes E2E focados aprovados. A integração completa depende de categorias e referências.
- Importador recebeu schema JSON v1 e relatórios de erros/duplicidades no arquivo. Fixture local foi importada duas vezes no PGlite e teste injetou falha para verificar rollback; dry-run não consulta o banco nem registra auditoria.
- PWA de produção passou no teste offline antes das últimas alterações. A revisão detectou risco em precache falho e fallback entre versões; o worker foi ajustado e seus quatro testes unitários passaram, aguardando novo build/preview.
- Tentativas mobile paralelas falharam com conflito no cache Vite; execução isolada posterior passou 22 testes e ignorou 1 específico de produção, que passou separadamente.
- `npm audit --omit=dev` reportou 11 avisos no estado local, incluindo advisory crítico do Vite de desenvolvimento exposto. Atualização e revalidação permanecem pendentes.
- Vite e `cross-spawn` foram atualizados localmente; último audit completo: 0 críticos, 12 altos e 15 moderados. Nenhuma correção forçada foi aplicada.
- RPCs v3/v4 e migrations locais adicionaram categorias, referências, CAS e preservação por patch. Mudanças diretas em filhos invalidam tokens, inclusive em movimentação entre receitas; PGlite cobriu rollback, permissões e versões obsoletas.
- O editor usa v4, mantém rascunhos em memória separados por administrador e distingue rejeição confirmada de resultado incerto, sem reenvio automático. Recuperação não sobrevive à recarga ou ao fechamento.
- Importador v2 valida tempos, referências e precisão. A opção `--dry-run --report-sql` gera consulta parametrizada somente leitura; PGlite verificou RLS, deduplicação sequencial e ausência de alterações. Nenhum lote real foi importado.
- Runner opt-in para PostgreSQL Docker descartável foi preparado; seus guardas e fixture sequencial passaram, mas o ensaio de duas sessões não foi executado porque Docker não está disponível. Deadlocks continuam possíveis.
- Revisão independente consolidada de segurança: nenhuma vulnerabilidade concreta encontrada nas áreas revisadas. Sem alegação de validação de Supabase local ou concorrência real.
- Validação final: typecheck, lint (11 avisos), build e 45 testes Node/PGlite passaram. Mobile: 62 passaram e 1 PWA de produção foi ignorado; Planner: 3/3 desenvolvimento e 3/3 React de produção. Preview de produção: 7 passaram, incluindo PWA offline, e 1 teste da moldura de desenvolvimento foi ignorado.
- Após a suíte, o teste PGlite focado também confirmou preservação de cozinha, idioma, estimativa, nota de tempo e outros campos editoriais em edição parcial; teste e lint direcionados passaram.
- Uma primeira tentativa de selecionar o teste de produção não encontrou testes por causa do seletor de caminho; a execução corrigida passou. Nenhuma migration remota, deploy, commit ou push foi realizado.

