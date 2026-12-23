# Revisão do Smart Cart — 08/10/2026

Preços como **39,99** funcionam na inclusão de produtos, na edição, no modo mercado e no orçamento. A exibição mantém a vírgula após sair do campo e recarregar a página. Os testes confirmam **39,99 × 2 = 79,98**, edição para **19,95 × 2 = 39,90**, persistência e registro correto no histórico.

Captura da interface: [preço 39,99 em uma tela de 390 pixels](artifacts/revisao-mobile-39-99.png).

## Escopo e correções

Foi revisado o aplicativo ativo na raiz, com foco em campos monetários, cálculos, armazenamento, sincronização, autenticação, navegação, compartilhamento, cache offline e configuração dos pacotes Android/iOS. A subpasta `smart-cart-main/` permanece como cópia arquivada. Os componentes genéricos de interface foram verificados pelo TypeScript/lint; esta revisão não é uma prova formal da ausência de falhas em todo o código.

- Formatação dos campos de preço e orçamento com duas casas e vírgula, preservando zero e centavos. A conversão para número continua aceitando ponto ou vírgula, e rejeita negativos, texto, valores fora do limite e frações de centavo.
- Cartões acomodam nomes longos sem empurrar os botões e os campos para fora da tela. A área de edição também mantém o campo de preço dentro da largura disponível.
- Histórico e frequência usam dicionários sem protótipo, evitando falhas com nomes como `constructor` e `__proto__`, inclusive na combinação dos dados de sincronização.
- O pacote móvel reutiliza um HTML de entrada. Seu conteúdo dependente da rota passa a montar após a hidratação, corrigindo erros React 418 observados no WebKit. A versão web mantém seu comportamento de renderização.
- `shell-quote` atualizado de 1.10.0 para 1.12.0 e `source-map-js` de 1.2.1 para 1.2.2 no lockfile. A auditoria caiu de duas vulnerabilidades para zero. Referências: [aviso shell-quote](https://github.com/advisories/GHSA-pqg4-j6r4-53mv) e [aviso source-map-js](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).
- Novos testes de toque em larguras de 320, 390 e 412 pixels verificam inclusão, orçamento, edição, quantidade, recarga, compra e histórico. Todos os campos monetários usam `type="text"` e `inputMode="decimal"`, permitindo vírgula e solicitando teclado decimal.
- Adicionado `npm run test:mobile:bundle`, que inicia automaticamente a prévia do pacote móvel. A configuração permite `MOBILE_TEST_BROWSER=webkit`; o fluxo de CI inclui build móvel e testes nos dois motores. A CI ainda não foi executada no GitHub.

## Resultados

| Verificação | Resultado |
| --- | --- |
| TypeScript | Aprovado |
| ESLint | Zero erros; 11 avisos existentes de Fast Refresh |
| Testes de lógica, sincronização e SQL/RLS | 19 aprovados |
| Build web de produção | Aprovado |
| Build móvel de produção | Aprovado |
| Navegador Chrome em desenvolvimento | 13 aprovados; 1 exclusivo de produção não executado |
| Pacote móvel no Chrome | 12 aprovados; 2 cenários exclusivos de web/desenvolvimento não executados |
| Pacote móvel no WebKit | 12 aprovados; 2 cenários exclusivos de web/desenvolvimento não executados |
| Web de produção no Chrome | 13 aprovados, incluindo recarga offline real; 1 exclusivo de desenvolvimento não executado |
| Web de produção no WebKit | 12 aprovados; 1 cenário offline limitado pelo navegador de teste; 1 exclusivo de desenvolvimento não executado |
| npm audit | Zero vulnerabilidades reportadas |

No teste de PWA offline do WebKit, `context.setOffline(true)` seguido de `page.reload()` produziu **WebKit encountered an internal error**. O mesmo comportamento está reportado no projeto Playwright, inclusive com service worker que retorna uma resposta literal: [issue 42775](https://github.com/microsoft/playwright/issues/42775). Isso impede confirmar por esse teste a recarga offline no Safari; o cenário passou no Chrome. A primeira rodada de desenvolvimento no WebKit também teve falhas de importação de módulos; os fluxos equivalentes passaram nos pacotes compilados após as correções, exceto pela limitação offline descrita.

## Reproduzir

No PowerShell:

```powershell
npm.cmd run check
npm.cmd run build:mobile
npm.cmd run test:mobile:bundle
$env:MOBILE_TEST_BROWSER = 'webkit'
npm.cmd run test:mobile:bundle
Remove-Item Env:MOBILE_TEST_BROWSER
npm.cmd run test:production
```

Para testar WebKit, instale primeiro `node node_modules/@playwright/test/cli.js install webkit`.

## Limites e pendências

- Telas de smartphone e toque foram simulados em navegador. Não foram executados Android/iOS em aparelhos físicos nem gerados APK/IPA. A tecla decimal exibida depende do teclado, idioma e sistema; a aplicação solicita o teclado decimal e aceita tanto vírgula quanto ponto.
- Os builds atualizados estão em `.output/` e `dist-mobile/`. Para levar o pacote aos projetos nativos, execute `npm.cmd run mobile:sync` antes de compilar nas ferramentas Android/iOS.
- Testes SQL/RLS usam Postgres embarcado com a infraestrutura Supabase simulada. A revisão atual não realizou novas alterações no banco remoto.
- Login Google ainda depende das credenciais do Google Cloud. Cadastro por email foi verificado na integração anterior, conforme `SUPABASE.md`.
- Smart Spaces permanece desativado na interface; não foi habilitado nesta revisão.
- Avisos de bundle grande e de ferramentas permanecem; não impediram os builds.
- Nenhuma publicação foi realizada.
