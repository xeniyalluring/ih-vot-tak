# IH VOT TAK

Открытый демо-проект для Казахстана: WATCH, WRITE, SHOP и THEATRE на одном сайте.
Начисления 1 символ = 1 ₸, каталог 137 надувных товаров с ценами Kaspi и AliExpress,
вход по email, билеты Eventbrite.

- Демо (GitHub Pages): https://xeniyalluring.github.io/ih-vot-tak/ — `docs/index.html`
- Каталог: https://xeniyalluring.github.io/ih-vot-tak/catalog.html — 137 товаров (47 Kaspi + 90 AliExpress), поиск и фильтры
- Код: https://github.com/xeniyalluring/ih-vot-tak

**Это демо: пилот закрыт блокерами.** Реальные деньги и Kaspi в пилот не входят.

## Новогодний эфир — 1 января 2027

Платная трансляция на канале Xeni Y Alluring: https://youtube.com/live/MtD5i7GkiZM —
1 января в 12:00 (Кызылорда), 290 ₸ за час, Kaspi Gold +7 771 834 4274.
Подробности и запуск: `media/newyear/LIVE.md`.

## Что где

- `docs/` — статическое демо для GitHub Pages: `index.html` (WATCH, WRITE, SHOP, THEATRE) и `catalog.html` (каталог с поиском и фильтрами).
- `catalog/` — данные каталога: `catalog.json` (137 товаров с ценами и ссылками), `kaspi_inflatables.json`, `aliexpress_inflatables.json`, `temu_products.json` (97 товаров Temu без цены — карточки закрыты), `watch_platforms.json`, `eventbrite_events.json`.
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

## Статус на сегодня (27.12.2026)

**NO-GO для пилота.** По матрице допуска (`ops/PILOT_GATE_MATRIX_RU.md`) остаются открыты 4 блокера
(`ops/NO_GO_REMEDIATION_RU.md`):

| ID | Блокер | Статус | Кто закрывает |
|---|---|---|---|
| B01 | CI восстановления в GitHub | закрыт: workflow зелёный (`PostgreSQL restore CI`) | DevOps |
| B02 | Восстановление реального staging-дампа | открыт | DBA |
| B03 | MFA-секреты: миграция и проверка без вывода секретов | открыт: процедура проверена на синтетике (`ops/B03_PROTOCOL_RU.md`), на реальной базе не выполнялось | Security |
| B04 | Доступ A/B: отрицательные тесты чтения/записи и RLS | закрыт локально, протокол `ops/B04_B05_PROTOCOL_RU.md` | Backend QA |
| B05 | Двойные начисления: конкурентность и уникальность eventId | закрыт локально, протокол `ops/B04_B05_PROTOCOL_RU.md` | Backend |
| B06 | VPS: закрытый PostgreSQL, HTTPS, MFA администратора | открыт | DevOps |
| B07 | Персональные данные: основания, согласия, хранение (РК) | открыт | Юрист |

Реальные деньги и Kaspi в пилот не входят.

## Что уже проверено

- CI восстановления в GitHub (`PostgreSQL restore CI`) — зелёный на каждом пуше в `main`.
- `backend/tests`: 20 из 20 тестов проходят на локальной PostgreSQL 19 (`ihvt_test`):
  включая RLS-изоляцию A/B (B04) и конкурентные начисления (B05) — протокол
  `ops/B04_B05_PROTOCOL_RU.md`. Без `TEST_DATABASE_URL` интеграционные тесты пропускаются.
- B03 (MFA): `backend/migrate-mfa.mjs` и `ops/check-mfa-secrets.mjs` прогнаны на отдельной синтетической базе `ihvt_b03`: 2+1 открытых секрета зашифрованы, сканер PASS, повторный прогон идемпотентен, отрицательный тест ловит открытое значение — `ops/B03_PROTOCOL_RU.md`.
- `ops/check_workflow.py` — «PASS: YAML structure and required CI safeguards».
- Синтаксис `restore-ci.sh`, `verify-restore.sh`, `backup-staging.sh`, `check-mfa-secrets.mjs` — в порядке.
- Реальная PostgreSQL и VPS не запускались: это и есть блокеры B02 и B06.

## С чего начать

1. B02 — восстановить обезличенный staging-дамп через `verify-restore.sh` в отдельную пустую БД и сверить таблицы.
2. B03 — миграция MFA (`backend/migrate-mfa.mjs`, `001_mfa_migration.sql`) и отчёт `check-mfa-secrets.mjs` без значений секретов.
3. B06 — VPS: закрытый PostgreSQL, HTTPS, MFA администратора, секреты вне репозитория.
4. B07 — юридическая проверка по `packages/03_api-rls-kz-law/KZ_LEGAL_CHECKLIST_RU.md`.
5. Повторить QA-прогон по `ops/QA_INSTRUCTIONS_RU.md`, заполнить
   `ops/QA_RUN_REPORT_TEMPLATE_RU.md` и принять решение GO/NO-GO.

Файл `ops/README_RU.md` — это README самого последнего пакета (14), не общий.
Общий — этот.
