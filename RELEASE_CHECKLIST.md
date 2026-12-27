# Checklist de publicação

**Bloqueada:** a implementação de autenticação obrigatória ainda está em validação.

- [ ] Verificar acesso anônimo e direto a todas as rotas privadas, sem exposição inicial.
- [ ] Validar cadastro, login, logout, expiração, renovação e restauração de sessão com Auth real em ambiente autorizado.
- [ ] Validar confirmação de e-mail, SMTP e recuperação de senha ponta a ponta, incluindo links inválidos e expirados.
- [ ] Validar RLS e permissões administrativas usando contas distintas.
- [ ] Validar troca de contas, preservação de dados locais e respostas assíncronas tardias.
- [ ] Corrigir e validar expiração visual e isolamento de recovery após recarga.
- [ ] Implementar armazenamento exclusivo no servidor para listas e Planner, preservar estados não sincronizados e testar concorrência.
- [ ] Migrar dados locais apenas para a conta confirmada; reler e verificar o conteúdo, reconciliar conflitos e pedir confirmação antes de remover cada cópia. Não associar dados guest automaticamente.
- [ ] Validar limites, retenção e recuperação de cota do arquivo privado; não oferecer exclusão de arquivo sem confirmação explícita.
- [ ] Validar PWA, atualização do service worker, offline e navegação após logout.
- [ ] Executar testes automatizados, TypeScript, lint e build de produção; registrar falhas e exclusões.
- [ ] Concluir revisão independente de segurança e resolver achados relevantes.
- [ ] Confirmar ambiente correto, URLs de redirecionamento, templates, limites de abuso e configuração OAuth antes do deploy.
- [ ] Obter autorização separada antes de aplicar migrations, publicar, fazer commit ou push.
