# Revisão para publicação — 03/10/2026

Revisão mais recente de código e smartphones: [REVISAO-MOBILE.md](REVISAO-MOBILE.md). Configuração atual do banco: [SUPABASE.md](SUPABASE.md). As informações abaixo são o registro histórico de 03/10/2026.

Código corrigido e validado localmente. A liberação para usuários ainda depende de
aplicar/conferir migrações no Supabase real, testar contas reais e definir a hospedagem.
Nenhum banco remoto foi alterado e nenhum site foi publicado nesta revisão.

A raiz é a versão validada. A subpasta smart-cart-main/ é uma cópia anterior
preservada e ignorada pelo lint/Git; não deve ser usada para publicar.
Esta pasta não tem repositório Git inicializado; não foi criado commit.

## Correções

- Cinco erros iniciais de TypeScript e incompatibilidade do roteador após atualização.
- Novos itens iniciam com quantidade 1; preços voltam a entrar no total.
- Cartões e compartilhamento usam o mesmo arredondamento monetário.
- Rejeição de valores monetários inválidos, excessivos ou com frações de centavo.
- Recuperação de listas, histórico, mercados e sugestões com armazenamento malformado.
- Testes de armazenamento carregam o módulo real de cálculos.
- Autenticação trata falha de carregamento, desmontagem e corrida entre eventos.
- Erros ao estabelecer sessão OAuth são propagados; redirecionamento pós-login limitado ao convite interno.
- Logout limpa dados visíveis e preserva pendências em uma cópia local por conta.
- Gravação condicionada a updated_at: outra versão não é sobrescrita silenciosamente.
  Conflitos aparecem em Configurações; a escolha salva antes ambas as versões localmente.
- Falhas de perfil/avatar e logout não deixam controles presos ou promessas sem tratamento.
- Cache offline exclui login, convites, APIs e páginas de erro; limpa apenas caches deste app.
- Prévia corrigida para executar o Worker Cloudflare compilado.
- Dependências vulneráveis atualizadas, com testes dos overrides de tar, uuid e sharp.
- .env ignorado, .env.example e validação que impede chaves privilegiadas no build.
- CI preparada para tipos, lint, testes, auditoria, build e navegador.

## Validação

- TypeScript: aprovado.
- Builds web e móvel: aprovados; instalação com npm ci --dry-run validada.
- ESLint: zero erros; 11 avisos de Fast Refresh em módulos com exportações mistas.
- Node/Postgres local: 17 testes de cálculos, sincronização, falhas, troca de conta,
  conflitos, migrações/RLS e compatibilidade das ferramentas móveis.
- Navegador em desenvolvimento: sete cenários aprovados; cenário exclusivo de produção pulado.
- Navegador com pacote de produção: sete cenários aprovados; moldura de desenvolvimento pulada.
- Cobertura: compra, preços, quantidade, histórico, persistência, telas móveis/desktop,
  configurações/login/404, dados inválidos e recarga offline real.
- Auditoria npm: de 27 ocorrências iniciais (uma crítica) para zero nesta revisão.
- Supabase /auth/v1/health e /auth/v1/settings: HTTP 200; e-mail e Google habilitados,
  cadastro permitido e confirmação automática de e-mail ativa.

Os testes SQL executam todas as migrações em Postgres embarcado (PGlite), simulando
schemas/papéis de infraestrutura Supabase. Testam SQL e RLS reais do aplicativo,
mas não substituem validar Auth, Storage, Realtime e advisors no serviço remoto.
Os testes de navegador não usam credenciais de usuários reais.

## Banco remoto pendente

A integração Supabase retornou uma lista vazia de projetos. Não foi possível conferir
migrações aplicadas, executar advisors nem testar contas reais em lnaqxiqplmanvcnqkgmp.

Conferir/aplicar em ordem somente as migrações ausentes, especialmente:

1. 20260926230000_require_invitation_to_join.sql: impede ingresso direto sem convite.
2. 20261003231700_production_security.sql: grants explícitos, helpers limitados ao usuário,
   bloqueio de movimentação indevida de mensagens/comentários, bucket privado de avatares
   com limite de 5 MB e remoção de triggers duplicados.

Smart Spaces segue desativado na interface. Isso não dispensa corrigir as políticas
do banco: a API existe independentemente da interface.

## Limites

- Não houve teste de carga nem validação dos limites dos planos da hospedagem/banco.
- SMTP, callbacks no domínio final, backups e entrega de e-mail ainda precisam de validação.
- A sincronização usa retratos completos: conflitos exigem escolha, sem fusão automática.
  A cópia de recuperação fica no navegador em lista-inteligente-conflict-backup-<userId>.
- Avisos de tamanho de bundle e das ferramentas permanecem, sem impedir o build.
- CI escrita e verificada localmente; ainda não executada no GitHub.
- Nenhum binário foi enviado às lojas nem testado em aparelhos físicos.

Consulte PUBLICACAO.md para reproduzir as verificações e preparar a liberação.

Referências: [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[funções Postgres](https://supabase.com/docs/guides/database/functions) e
[Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/).
