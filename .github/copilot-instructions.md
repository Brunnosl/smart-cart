# Cart Smart — instruções para agentes

- Leia `README.md`, `AGENTS.md`, `PROJECT_STATUS.md`, `ROADMAP.md` e `DATABASE_SCHEMA.md` antes de mudanças amplas.
- Preserve alterações locais não commitadas; não use reset/checkout destrutivos.
- Não altere produção, aplique migrations remotas, publique apps ou faça push sem autorização explícita.
- Nunca solicite ou grave credenciais em arquivos versionados. Não exponha service-role/secret keys no frontend.
- Reutilize os módulos existentes de listas, receitas, autenticação, sincronização e cálculos.
- Mantenha tipos estritos. Não acrescente `any` ou casts inseguros para contornar tipos.
- Receitas públicas devem estar `published` e `verified`; não invente conteúdo, preços ou imagens.
- Dados privados devem ser isolados por usuário, com RLS e testes.
- Para migrations, use alterações aditivas/idempotentes e nunca reescreva migrations compartilhadas.
- Faça alterações pequenas e alinhadas à fase autorizada do roadmap.
- Execute validações pertinentes: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; para mudanças mobile, `npm run test:mobile`.
- Relate evidências, limitações e resultados reais. Não declare trabalho concluído sem validar.

