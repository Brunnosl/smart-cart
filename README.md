# Cart Smart

Aplicativo PWA/mobile para organização de compras, controle de orçamento, histórico de preços, receitas e planejamento alimentar.

## Stack

- React 19
- TanStack Start e TanStack Router
- TypeScript
- Tailwind CSS e shadcn/ui
- Supabase Auth, PostgreSQL, RLS e Realtime
- Vite
- Capacitor para Android e iOS
- Node test runner e Playwright

## Desenvolvimento

```powershell
npm install
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

## Validação

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:mobile
npm run check:backend
```

## Estrutura

- `src/routes`: páginas e rotas.
- `src/components`: componentes reutilizáveis.
- `src/hooks`: autenticação, sincronização e estado da aplicação.
- `src/lib`: domínio, cálculos, persistência e integrações.
- `supabase/migrations`: schema versionado.
- `scripts`: preparação, auditoria e execução.
- `tests`: testes unitários, integração, banco e mobile.

## Regras

- Não recriar funcionalidades existentes.
- Não publicar receitas sem revisão editorial.
- Não aplicar migrations remotas sem autorização e backup.
- Não colocar chaves privilegiadas em variáveis `VITE_*`.
- Usar RLS e escopo por usuário.
- Preservar dados locais durante logout e troca de conta.
- Tratar preço como informação conhecida apenas quando registrado ou fornecido pelo usuário.

