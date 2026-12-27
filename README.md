# IH VOT TAK — сводная папка проекта

Все 20 файлов от 25 декабря 2026 года собраны в одну папку: 6 HTML-прототипов
и 14 архивов (история сборок backend/защиты по порядку).

## Что где

- `prototypes/` — 6 HTML-прототипов, от простого к последнему:
  1. `Скачать IH VOT TAK (.html).html` — первый интерактивный прототип
  2. `__IH VOT TAK_ каталог, поиск и оптовые покупки__.html` — каталог, поиск, опт
  3. `Скачать IH VOT TAK с категориями и тестами.html` — категории и тесты
  4. `__IH VOT TAK_ мобильная HTML-версия с редактором товаров__.html` — мобильная версия, редактор
  5. `IH VOT TAK_ обновлённый прототип.html` — обновлённый прототип
  6. `__IH VOT TAK_ безопасная синхронизация__.html` — последняя версия (та же, что `index.html` в пакетах 01–03)
- `backend/` — последняя версия серверного кода (из пакета 10): Node.js + PostgreSQL,
  MFA с шифрованием и ротацией ключей, миграции, тесты (`tests/`), инструкции
  (`DEPLOY_RU.md`, `PRELAUNCH_CHECKLIST_RU.md`, `SECURITY_AUDIT_PLAN_RU.md` и др.)
- `ops/` — документы и скрипты запуска/эксплуатации из последних пакетов:
  бэкап и откат (`BACKUP_ROLLBACK_RU.md`, `backup-staging.sh`), проверка восстановления
  (`verify-restore.sh`), аудит MFA-секретов (`check-mfa-secrets.mjs`), GitHub Actions
  (`.github/workflows/postgres-restore.yml`, `check_workflow.py`), матрица допуска
  (`PILOT_GATE_MATRIX_RU.md`), QA-инструкции, NO-GO-план (`NO_GO_REMEDIATION_RU.md`)
- `packages/01…14` — все 14 архивов в хронологическом порядке (по внутренним датам,
  от ранних до поздних); 14 — самый новый.

## Статус на сегодня

**NO-GO для пилота.** По матрице допуска (`ops/PILOT_GATE_MATRIX_RU.md`) открыты 7 блокеров
(`ops/NO_GO_REMEDIATION_RU.md`):

| ID | Блокер | Кто закрывает |
|---|---|---|
| B01 | CI восстановления не запущен в GitHub | DevOps |
| B02 | Не проверено восстановление реального staging-дампа | DBA |
| B03 | MFA-секреты: миграция и проверка без вывода секретов | Security |
| B04 | Доступ A/B: отрицательные тесты чтения/записи и RLS | Backend QA |
| B05 | Двойные начисления: конкурентность и уникальность eventId | Backend |
| B06 | VPS: закрытый PostgreSQL, HTTPS, MFA администратора | DevOps |
| B07 | Персональные данные: основания, согласия, хранение (РК) | Юрист |

Реальные деньги и Kaspi в пилот не входят.

## Что уже проверено (локально)

- `backend/tests`: 20 из 20 тестов проходят на локальной PostgreSQL 19 (`ihvt_test`):
  включая RLS-изоляцию A/B (B04) и конкурентные начисления (B05) — протокол
  `ops/B04_B05_PROTOCOL_RU.md`. Без `TEST_DATABASE_URL` интеграционные тесты пропускаются.
- `ops/check_workflow.py` — «PASS: YAML structure and required CI safeguards».
- Синтаксис `restore-ci.sh`, `verify-restore.sh`, `backup-staging.sh`, `check-mfa-secrets.mjs` — в порядке.
- CI в GitHub и реальная PostgreSQL/VPS не запускались: это и есть блокеры B01–B02, B06.

## С чего начать

1. B01 и B02 — доказать восстановление: запустить `ops/.github/workflows/postgres-restore.yml`
   в репозитории, затем восстановить staging-дамп через `verify-restore.sh` в отдельную пустую БД.
2. B03–B06 — миграция MFA (`backend/migrate-mfa.mjs`, `001_mfa_migration.sql`), тесты
   доступа и начислений на PostgreSQL, настройка VPS.
3. B07 — юридическая проверка по `packages/03_api-rls-kz-law/KZ_LEGAL_CHECKLIST_RU.md`.
4. Повторить QA-прогон по `ops/QA_INSTRUCTIONS_RU.md`, заполнить
   `ops/QA_RUN_REPORT_TEMPLATE_RU.md` и принять решение GO/NO-GO.

Файл `ops/README_RU.md` — это README самого последнего пакета (14), не общий.
Общий — этот.
