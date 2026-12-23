# Publicação do Smart Cart

Use a **raiz deste projeto**, onde estão este arquivo e package.json.
Não publique a cópia antiga em smart-cart-main/ nem os arquivos de artifacts/.

## Preparação local

Use Node.js 24 e npm com package-lock.json. O arquivo legado bun.lockb não foi
validado. No PowerShell, use npm.cmd se npm.ps1 estiver bloqueado.

Configure as variáveis de .env.example com o projeto desejado. A chave deve ser
publishable ou anon; nunca service_role ou sb_secret. Variáveis VITE_* são
incorporadas ao build: mudar o destino exige recompilar.

```sh
npm ci
npm run check
npm audit --audit-level=moderate
npm run test:mobile
npm run test:production
npm run check:backend
```

Os testes usam Chrome instalado localmente; na CI, Chromium do Playwright.
test:production requer o build anterior e inicia a prévia automaticamente.
Para inspecionar manualmente, execute npm run preview e abra http://127.0.0.1:4173.
Pare a prévia antes de recompilar, para evitar bloqueios de arquivos no Windows.
check:backend é somente leitura e não comprova permissões do banco.

## Antes de liberar usuários

1. Acessar o Supabase correspondente, conferir o histórico e aplicar somente migrações
   ausentes, incluindo as duas destacadas em REVISAO.md. Executar os advisors.
2. Definir o domínio HTTPS e configurar Site URL/Redirect URLs no Supabase e callbacks
   OAuth. Conferir cadastro, confirmação de e-mail e SMTP.
3. Testar com duas contas: cadastro/login/logout, perfil/avatar, isolamento de dados,
   sincronização entre navegadores, conflito entre dispositivos e sessão expirada.
4. Conferir backup/restauração e limites do plano para o volume esperado.
5. Definir domínio e hospedagem antes de publicar.

## Artefato web

A configuração atual gera o Worker Cloudflare em .output/server/ e os estáticos
em .output/public/. A configuração final está em .output/server/wrangler.json.
**Não basta enviar somente .output/public/**: o aplicativo usa servidor.

No Cloudflare, selecionar Worker/conta corretos, revisar o nome em wrangler.jsonc,
recompilar e usar a configuração gerada. Se escolher Lovable, sincronizar esta
versão da raiz antes de publicar lá. Nenhum destino foi publicado nesta revisão.

SEO e sitemap ainda usam https://cartsmart.lovable.app. Se o domínio final mudar,
atualizar as referências antes do build.

## Conflitos e recuperação

Configurações oferece manter o dispositivo atual ou usar a nuvem quando houver
edições concorrentes. A escolha substitui a outra versão após guardar ambas no
armazenamento local, na chave lista-inteligente-conflict-backup-<userId>.
Essa cópia não substitui backup do banco e se perde ao limpar os dados do navegador.

## Aplicativos móveis

npm run build:mobile gera dist-mobile/client; npm run mobile:sync copia o pacote
para Android/iOS. Publicar a web não atualiza os binários das lojas.
Veja MOBILE.md para os passos específicos dessas plataformas.
