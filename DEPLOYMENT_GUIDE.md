# Orientações de implantação

Não publicar enquanto os requisitos de autenticação e segurança em [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md) não estiverem atendidos. Os ambientes remotos não foram alterados nesta etapa.

Antes de qualquer alteração autorizada, confirmar o projeto Supabase correto, fazer backup e revisar migrations, RLS e permissões. Verificar no serviço Auth as URLs do aplicativo e dos callbacks, SMTP, templates, confirmação de e-mail, tempos de expiração e proteção contra abuso. Validar o fluxo completo em Supabase local ou homologação autorizada, sem contas de teste em produção.

OAuth permanece desabilitado por padrão; `VITE_GOOGLE_AUTH_ENABLED=true` só deve ser usado após configurar e testar o provedor e os redirecionamentos. Links de recuperação nativos exigem validação em dispositivo real. A aplicação falha fechada quando não consegue verificar a sessão; sem conexão, a PWA apresenta uma página offline genérica em vez de dados privados.

Listas locais sem proprietário não são atribuídas automaticamente. Antes de disponibilizar uma importação, exigir revisão e confirmação explícita e preservar o backup original.

A migration local `20261226223300_private_snapshot_archive.sql` é apenas a base do arquivo privado: não faz upload, migração ou limpeza. Antes de implantá-la, revisar limites, RLS, RPCs, retenção e concorrência em PostgreSQL/Supabase local. Executar o upgrade em transação e com clientes de versões intermediárias inativos: revogar uma RPC antiga não cancela chamadas já em andamento. A geração deve ser relida e conciliada após qualquer exclusão; não repetir automaticamente resultado incerto nem reutilizar operação já removida. A interface de confirmação e o funcionamento exclusivo no servidor ainda não existem.
