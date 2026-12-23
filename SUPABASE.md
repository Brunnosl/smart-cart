# Supabase do Smart Cart

Projeto: `smart-cart`, região São Paulo (`sa-east-1`), organização `brunnohp98@gmail.com's Org`, plano gratuito.

- Referência: `echwsmckksceinluxcyl`
- Painel: https://supabase.com/dashboard/project/echwsmckksceinluxcyl
- API: https://echwsmckksceinluxcyl.supabase.co

O `.env` local contém a URL e a chave pública. Não use chaves secretas ou `service_role` em variáveis `VITE_*`. A estrutura existente é reaproveitada pelas 16 migrações em `supabase/migrations`; registros do projeto anterior não são importados. A cópia arquivada em `smart-cart-main/` não é o aplicativo ativo.

## Executar localmente

No terminal PowerShell, use `npm.cmd` para evitar bloqueios da política de execução:

```powershell
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Abra http://localhost:5173. Validações: `npm.cmd run check` e `npm.cmd run check:backend`.

## Configurações no painel de autenticação

As configurações foram aplicadas e verificadas pela Management API do Supabase:

- Site URL: `http://localhost:5173`.
- Redirect URLs: `http://localhost:5173`, `http://127.0.0.1:5173` e `com.smartcart.app://auth/callback`.
- Email e cadastro habilitados; senha mínima de oito caracteres.
- Confirmação de email desativada para permitir testes locais sem SMTP. Antes de abrir o app ao público, configure SMTP e reative a confirmação.

O token de acesso usado na operação permaneceu somente em memória, sem ser gravado no projeto. Como foi compartilhado no chat, revogue-o em Account > Access Tokens; revogue também a chave secreta compartilhada anteriormente.

## Habilitar Google

O botão Google usa diretamente `supabase.auth.signInWithOAuth`, tanto na web como no app nativo. Para concluir o provedor:

1. Acesse https://console.cloud.google.com/auth/overview e crie ou escolha seu projeto Google Cloud.
2. Configure nome do app, email de suporte e público. Se estiver em modo de teste, inclua seu email entre os usuários de teste.
3. Configure os escopos `openid`, `userinfo.email` e `userinfo.profile`.
4. Crie um cliente OAuth do tipo **Aplicativo da Web**.
5. Em origens JavaScript autorizadas, adicione `http://localhost:5173` e `http://127.0.0.1:5173`.
6. Em URIs de redirecionamento autorizados, adicione exatamente:

   `https://echwsmckksceinluxcyl.supabase.co/auth/v1/callback`

7. Em Authentication > Sign In / Providers > Google no Supabase, habilite o provedor e salve Client ID e Client Secret diretamente no painel. Não envie o Client Secret pelo chat nem o coloque no frontend.
8. Depois de salvar, execute `npm.cmd run check:backend` e teste o botão Google no navegador.

Documentação: https://supabase.com/docs/guides/auth/social-login/auth-google e https://supabase.com/docs/guides/auth/redirect-urls.

## Dados anteriores

As listas do navegador permanecem no armazenamento local; a sincronização existente controla a associação desses dados ao usuário autenticado. O banco novo começa sem usuários e sem listas. O código de sincronização e as migrações são reaproveitados. O banco anterior não está disponível pela conexão desta sessão, portanto seus registros não foram inspecionados nem apagados.

## Verificações realizadas

- As 16 migrações foram aplicadas ao banco novo.
- As nove tabelas públicas têm RLS habilitado; o bucket `avatars` é privado e limita uploads a 5 MiB.
- Seis tabelas de espaços estão publicadas no Realtime.
- TypeScript passou; ESLint terminou sem erros, com 11 avisos de Fast Refresh existentes.
- Os 17 testes passaram, incluindo isolamento entre usuários, convites, avatares e sincronização.
- O build web de produção passou com a configuração do novo Supabase; o processo não publicou o app.
- `/auth/v1/health` e `/auth/v1/settings` responderam HTTP 200. Email e cadastro estão habilitados; a confirmação de email foi desativada para os testes locais. Google continua desabilitado até configurar suas credenciais.
- O advisor de segurança apontou quatro avisos sobre funções `SECURITY DEFINER` acessíveis a usuários autenticados: duas funções de convites e dois auxiliares de permissões. Seus acessos são intencionais na estrutura existente; os auxiliares validam `auth.uid()` e os testes cobrem o isolamento entre usuários. Os avisos não foram eliminados. Referência: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable.

Cadastro com sessão imediata e login real por email/senha foram testados pela API, assim como criação automática do perfil, gravação e leitura dos dados de sincronização e bloqueio de acesso anônimo a dados privados. As sessões da conta temporária foram revogadas e a conta e seus registros foram removidos ao final. Nenhuma conta de teste permanente foi criada. Login Google continua pendente das credenciais do Google Cloud.
