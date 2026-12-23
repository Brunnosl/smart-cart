# Smart Cart para Android e iPhone

O app agora tem projetos nativos Capacitor 8 em `android/` e `ios/`.
O mesmo código React alimenta o site e os aplicativos. O pacote nativo inclui
HTML, CSS e JavaScript locais; listas e histórico funcionam sem acesso ao
Supabase. Login e sincronização precisam de internet.

## Ver o aplicativo na tela de um celular

Na raiz do projeto:

```sh
npm install
npm run dev:mobile
```

Abre `http://127.0.0.1:5173/mobile-preview.html`. Você pode alternar entre
as molduras iPhone e Android, mudar o tema, adicionar produtos, navegar e
acompanhar as alterações no código ao vivo. Trata-se da interface real
executada no navegador, não de um emulador do sistema operacional.

No PowerShell, use `npm.cmd` quando a política de scripts bloquear `npm.ps1`.
A raiz é a pasta principal de desenvolvimento. A cópia interna
`smart-cart-main/` recebeu os mesmos arquivos; execute somente uma delas.

As imagens em `artifacts/` são capturas reais da prévia, com itens de exemplo
adicionados em uma sessão isolada. A lista pessoal do navegador não é alterada.

## Gerar e abrir os projetos nativos

```sh
npm run mobile:sync
npm run mobile:android
```

O primeiro comando gera `dist-mobile/client` e copia os arquivos para os dois
projetos nativos. O segundo abre o Android Studio após sincronizar.
Configure o SDK Android 36 e use Run com um aparelho USB ou emulador.
O projeto Android usa `minSdkVersion=24` e `targetSdkVersion=36`.
Para gerar um APK ou AAB, use as opções de build do Android Studio.

No Mac com Xcode instalado:

```sh
npm install
npm run mobile:ios
```

O projeto iOS usa Swift Package Manager. Selecione sua equipe de assinatura
no Xcode, um iPhone/simulador, e execute Run. Para distribuição, faça Archive.

O identificador inicial é `com.smartcart.app`, com nome **Smart Cart**.
Antes de publicar, ajuste o identificador para um que pertença ao seu projeto,
incluindo as configurações Android, iOS, Capacitor e os retornos de autenticação.

## Login no aplicativo

Login por e-mail e senha usa o Supabase existente. O Google no app nativo abre
o navegador do sistema e retorna por um link configurado com PKCE.

No painel do Supabase correspondente ao `.env`, adicione à lista de Redirect URLs:

```text
com.smartcart.app://auth/callback
```

Para Google, habilite o provedor Google no Supabase e configure as credenciais
e o callback HTTPS do provedor. O fluxo web existente com Lovable é preservado.
A confirmação de e-mail também usa o retorno ao aplicativo. O código PKCE é
associado ao aparelho que iniciou o cadastro/login.

As configurações remotas não foram alteradas, e login real/retorno do navegador
ainda precisam ser testados no aparelho. O projeto não recebe segredos de
servidor; só variáveis públicas `VITE_*` entram no pacote do cliente.

## Recursos adaptados

- Navegação inferior, botões para toque, margens de segurança e campos de preço.
- Teclado fechado ao abrir o app; navegação inferior recolhida com teclado nativo.
- Botão Voltar do Android, incluindo fechamento do painel de compartilhamento.
- Compartilhamento nativo, feedback háptico e barra de status conforme o tema.
- Ícone e telas de abertura gerados a partir do ícone existente em `resources/`.
- Service worker e moldura de prévia excluídos do pacote mobile.

## Verificações

```sh
npm test
npm run typecheck
npm run lint
npm run build:mobile
npm run test:mobile
```

`test:mobile` usa Chrome e exige o servidor de desenvolvimento ativo. Os testes
cobrem adicionar produtos, centavos, finalizar compra, histórico, navegação,
persistência, ausência de serviços externos e a moldura de prévia.
Para testar o pacote estático, execute `npm run preview:mobile` e defina
`MOBILE_TEST_URL=http://127.0.0.1:4174` no ambiente antes dos testes.

## O que ainda depende do ambiente nativo

Os projetos e os arquivos web estão gerados e sincronizados. Não foi compilado
um APK/AAB nem um IPA nesta máquina: ela não tem Android Studio/SDK e usa Windows.
Não foram executados emuladores Android, simulador iOS ou testes em aparelhos.
Assinatura, configurações de login remoto e publicação nas lojas ficam pendentes.

Documentação oficial: [ambiente Capacitor](https://capacitorjs.com/docs/getting-started/environment-setup)
e [modo SPA do TanStack Start](https://tanstack.com/start/latest/docs/framework/react/guide/spa-mode).
