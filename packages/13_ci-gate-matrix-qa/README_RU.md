# IH VOT TAK: CI восстановления PostgreSQL и пилотное QA

Скопируйте `.github/workflows/postgres-restore.yml` и `restore-ci.sh` в корень GitHub-репозитория, затем отправьте изменения в ветку. Workflow создаёт PostgreSQL 17, делает дамп тестовой БД, восстанавливает его в отдельную базу и проверяет запись. Не использует производственные данные.

Для проверки вручную нужен PostgreSQL и утилиты `psql`, `pg_dump`, `pg_restore`, `createdb`, `dropdb`; настройте PGHOST, PGUSER, PGPASSWORD и PGDATABASE, затем `bash restore-ci.sh`.

Этот CI проверяет механизм backup/restore, но не подтверждает восстановимость реальной базы IH VOT TAK, целостность MFA или RLS. Их нужно проверять отдельно на staging.

Источники: https://docs.github.com/actions/guides/creating-postgresql-service-containers ; https://www.postgresql.org/docs/current/app-pgrestore.html
