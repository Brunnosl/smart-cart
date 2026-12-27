# Segurança — autenticação obrigatória

## Situação

**Publicação bloqueada.** O guard de interface não substitui RLS, grants ou autorização no servidor. A revisão independente identificou problemas residuais e os testes com Auth e RLS reais ainda são necessários.

O acesso offline falha fechado quando a sessão não pode ser verificada. O service worker não deve armazenar navegações, callbacks, convites ou dados privados; a instalação de uma nova versão remove os caches antigos identificados pelo aplicativo.

Dados locais sem proprietário são preservados separadamente, sem atribuição automática a uma conta. A recuperação deve ser projetada com revisão e confirmação do usuário antes de importar qualquer dado. A interface de importação ainda não foi implementada.

## Achados pendentes

- **Médio:** o prazo exibido depende de `expires_at` armazenado no cliente; uma alteração prévia pode manter a tela visível após a expiração real do token, sem demonstrar acesso ao servidor com token vencido.
- **Médio:** a identificação da sessão de recuperação existe apenas em memória; após recarga ela pode ser tratada como sessão comum.
- **Médio:** backups, listas e Planner em `localStorage` podem ser lidos por quem usa o mesmo perfil do navegador. O isolamento da interface não é fronteira de confidencialidade para esse perfil.
- **Baixo:** callback nativo inválido ou duplicado pode impedir a inicialização; comportamento em aparelho não foi comprovado.
- **Baixo:** se Smart Spaces for reativado, um convite anônimo pode ser perdido no redirecionamento; o recurso está desativado.

O usuário escolheu preparar armazenamento exclusivo no servidor. A migration local de arquivo privado e RPCs não migra nem apaga dados; exige integração de cliente, verificação do conteúdo e confirmação explícita antes de qualquer limpeza local. A exclusão de um arquivo no servidor só deve ser oferecida após confirmação; a geração invalida operações iniciadas antes da exclusão. A base64 do arquivo é apenas codificação, não criptografia. Até a implantação e a migração verificadas, usar perfis de sistema ou navegador separados é a mitigação operacional para dispositivos compartilhados.

Uma revisão focada apontou risco condicionado à instalação prévia de uma versão intermediária da migration. O upgrade local preserva snapshots, recompõe contadores e revoga as RPCs antigas; um teste PGlite simulou essa situação. A revogação não cancela chamadas antigas já em andamento: uma implantação futura requer transação, quiescência dos clientes antigos e revisão em PostgreSQL real.

## Verificações externas obrigatórias

- Políticas RLS e permissões administrativas para cada tabela privada, usando usuários distintos no ambiente autorizado.
- Expiração e renovação de sessão, logout e troca de conta, inclusive em dispositivos e PWA.
- Confirmação de e-mail, SMTP, templates, URLs permitidas, expiração e recuperação de senha.
- Proteção contra abuso e enumeração no serviço Auth; mensagens genéricas na interface não garantem essa proteção.
- Configuração e testes de OAuth antes de habilitar provedores.

Não foram autorizadas alterações remotas nesta etapa.
