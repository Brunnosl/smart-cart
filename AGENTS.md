# AGENTS.md

Instruções permanentes para agentes que alterem este repositório.

## Prioridades

- Não recriar funcionalidades existentes.
- Preservar alterações locais não commitadas.
- Não remover ou ocultar dados.
- Não alterar produção sem autorização.
- Não adicionar chaves administrativas ao frontend.
- Não publicar receitas pendentes ou não revisadas.

## Validação

Execute antes de concluir uma alteração relevante:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## Banco

- Migrations novas devem ser aditivas e idempotentes quando possível.
- Não editar migrations já compartilhadas ou aplicadas.
- Usar RLS em tabelas privadas.
- Testar isolamento entre usuários no PGlite.
- Fazer backup e revisão antes de implantação remota.

## Receita

- Usar somente receitas `published` e `verified`.
- Nunca inventar ingredientes, rendimento, modo de preparo, preços ou imagens.
- Preservar dados editoriais e referências.

## Agentes

- Instruções do repositório: `.github/copilot-instructions.md`.
- Agentes customizados do VS Code: `.github/agents/*.agent.md`.
- Acompanhar atribuições e dependências em `AGENT_TASKS.md`.
- Não presumir isolamento de arquivos entre sessões ou agentes no mesmo workspace.
- Fazer trabalho paralelo de leitura em agentes independentes; para edições paralelas, exigir worktrees com base comprometida e segura.
- Tech Lead integra e executa as validações finais.

