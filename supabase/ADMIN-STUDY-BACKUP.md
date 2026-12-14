# Backup administrativo de estudos

Em **Administração de usuários → Backup e recuperação dos dados**, selecione todos os usuários ou um usuário e baixe o JSON. Mantenha cópias fora do sistema, com datas diferentes.

O arquivo contém os snapshots completos salvos na nuvem em `ciclo_study_state` e `performance_report_state`, identificados por e-mail. Inclui os planejamentos, histórico, revisões, estatísticas e configurações presentes nesses snapshots. Não é um dump completo do Postgres e não contém senhas, sessões de autenticação, permissões, logs de acesso ou dados ainda não sincronizados.

Para recuperar: escolha o arquivo, confira os usuários, selecione um usuário ou todos e confirme. Antes de substituir, a interface baixa os dados atuais. Aplicativos sem dados no arquivo são preservados. A correspondência usa o e-mail da conta existente, inclusive se ela foi recriada com outro UUID. A recuperação não cria contas nem altera acessos.

Feche outras abas e pause o estudo dos usuários envolvidos durante a recuperação. O servidor recusa alterações se a versão atual mudou desde a conferência. A restauração dos usuários selecionados é transacional: falhar em qualquer conta desfaz todo o lote.

## Instalação e validação

`admin-study-backup.sql` cria endpoints autorizados apenas para administradores ativos de `platform_access`. Funções privilegiadas ficam no schema privado, e wrappers públicos usam `security invoker`. Exportação e restauração são registradas no histórico administrativo.

Aplique esse arquivo no banco de destino depois das tabelas e do controle de acesso. A versão inicial foi aplicada pela migração remota `platform_admin_study_backup_restore`. Não é necessário reaplicar no projeto atual.

Execute `node --test tests/platform-admin.test.mjs tests/admin-study-backup.test.mjs`. O teste de integração `tests/admin-study-backup.sql` usa uma conta sintética dentro de uma transação encerrada com `rollback`, sem exportar conteúdo de contas reais. Ele verifica autorização, versão, exportação, restauração e atomicidade.
