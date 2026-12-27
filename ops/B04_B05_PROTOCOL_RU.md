# IH VOT TAK: протокол B04 (доступ A/B, RLS) и B05 (дубли начислений)

Дата: 27.12.2026. Окружение: локальная тестовая PostgreSQL 19.0 (conda-forge, `127.0.0.1:55432`),
база `ihvt_test`, только синтетические данные (случайные UUID и адреса `*@test.local`).
Секреты не использовались и в лог не выводились. Реальные деньги и Kaspi не задействованы.

Доказательства для матрицы допуска (`ops/PILOT_GATE_MATRIX_RU.md`, блокеры B04 и B05 в
`ops/NO_GO_REMEDIATION_RU.md`). Общий статус проекта остаётся NO-GO до закрытия B01–B07.

---

## 1. Что изменено в коде

### `backend/schema.sql` — RLS-политики (B04)

Добавлен раздел «Access control: row-level security»:

- Роль приложения `ihvt_app`: `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`,
  не владеет ни одной таблицей. Пароль задаёт DBA вне репозитория; в `schema.sql` секретов нет.
- Контекст транзакции, который выставляет API через `set_config(..., true)`:
  - `app.user_id` — UUID аутентифицированного пользователя;
  - `app.auth_flow = 'on'` — только для шагов до аутентификации (регистрация, поиск при входе,
    разбор session-токена, подтверждение e-mail, сброс пароля, выход по токену).
- Функции-предикаты: `app_current_user_id()`, `app_auth_flow()`, `app_is_reviewer()`
  (последняя читает только собственную строку `users`, поэтому не требует `SECURITY DEFINER`
  и не рекурсирует в политики).
- RLS включена на 8 таблицах: `users`, `sessions`, `claims`, `ledger`, `auth_tokens`,
  `reviewer_recovery_codes`, `security_audit`, `mfa_reissues`.
- `ledger` и `security_audit` — append-only: политик `UPDATE`/`DELETE` нет, поэтому изменить
  или удалить запись не может никто (кроме владельца таблиц). В `ledger` пишет только
  `app_is_reviewer()` (подтверждение задания).
- Просмотр чужих `claims` и `ledger` разрешён только роли `reviewer` (нужно для решения по заявке).
- Без заданного контекста любая политика ложна — доступ закрыт по умолчанию (fail closed).
- Глобальные таблицы `auth_limits` и `request_limits` (ключ — e-mail или хеш IP/устройства,
  персональных данных пользователя не содержат) намеренно оставлены без RLS.
- Права `ihvt_app`: `SELECT/INSERT/UPDATE/DELETE` на 10 таблиц, `USAGE/SELECT` на
  последовательности, `EXECUTE` на три функции; `CREATE` на схему `public` отозван.

Проверка после применения `schema.sql` (повторное применение идемпотентно):

```
          table          | rls
-------------------------+-----
 auth_limits             | f
 auth_tokens             | t
 claims                  | t
 ledger                  | t
 mfa_reissues            | t
 request_limits          | f
 reviewer_recovery_codes | t
 security_audit          | t
 sessions                | t
 users                   | t
```

```
tablename        |           policyname           |  cmd
-----------------+--------------------------------+--------
 auth_tokens     | auth_tokens_delete/insert/select/update | DELETE/INSERT/SELECT/UPDATE
 claims          | claims_delete/insert/select/update      | DELETE/INSERT/SELECT/UPDATE
 ledger          | ledger_insert, ledger_select            | INSERT, SELECT
 mfa_reissues    | mfa_reissues_delete/insert/select/update| DELETE/INSERT/SELECT/UPDATE
 reviewer_recovery_codes | ..._delete/insert/select/update  | DELETE/INSERT/SELECT/UPDATE
 security_audit  | security_audit_insert, security_audit_select | INSERT, SELECT
 sessions        | sessions_delete/insert/select/update    | DELETE/INSERT/SELECT/UPDATE
 users           | users_delete/insert/select/update       | DELETE/INSERT/SELECT/UPDATE
(28 строк)
```

### `backend/server.js` — API работает под ролью `ihvt_app`

Все запросы теперь выполняются в транзакции с контекстом:
`withUser(u.id, fn)` ставит `set_config('app.user_id', …)`, `withAuthFlow(fn)` —
`set_config('app.auth_flow','on')`. Логика эндпоинтов не менялась; подключение к БД — роль
`ihvt_app` (`DATABASE_URL`), не владелец таблиц.

---

## 2. B04: тест изоляции A/B

Файл `backend/tests/rls.integration.test.js` (7 тестов). Тест создаёт пользователей A (user),
B (reviewer), C (user) с синтетическими строками во всех 8 таблицах и проверяет под
`SET LOCAL ROLE ihvt_app` + `SET LOCAL app.user_id = A`:

| Таблица | SELECT чужих строк | SELECT строки B по PK | UPDATE строки B | DELETE строки B | INSERT строки B | Свои строки видны |
|---|---|---|---|---|---|---|
| users | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |
| sessions | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |
| claims | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |
| ledger | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |
| auth_tokens | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |
| reviewer_recovery_codes | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |
| security_audit | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |
| mfa_reissues | 0 | 0 | 0 строк | 0 строк | отказ 42501 | да |

Дополнительно проверено:

- без контекста (`app.user_id` не задан или чужой UUID) — 0 строк во всех 8 таблицах, INSERT → 42501;
- `ledger` и `security_audit`: UPDATE/DELETE собственных строк → 0 строк; обычный пользователь
  не может вставить строку в `ledger`;
- `ihvt_app` не superuser, не `BYPASSRLS`, не владелец таблиц, не может `CREATE TABLE`,
  `ALTER TABLE users DISABLE ROW LEVEL SECURITY`, `SET ROLE postgres` (прямое подключение
  под `ihvt_app`: `ERROR: permission denied to set role "postgres"`);
- `reviewer` видит `claims` и `ledger` других пользователей (для решения по заявке), обычный
  пользователь C их не видит.

Ручной демонстрационный прогон в `psql` (только `ihvt_test`):

```
--- as owner (postgres): всё видно, RLS обходится владельцем
       email
-------------------
 demo-a@test.local
 demo-b@test.local
(2 rows)

--- как ihvt_app без контекста: 0 строк
 users_visible_without_context
-------------------------------
                             0
(1 row)

--- как ihvt_app, app.user_id = A: видит только A
       email
-------------------
 demo-a@test.local
(1 row)

 b_claims_visible
------------------
                0
(1 row)

UPDATE 0
DELETE 0
ERROR:  new row violates row-level security policy for table "claims"

--- прямое подключение psql -U ihvt_app
 current_user | session_user
--------------+--------------
 ihvt_app     | ihvt_app
(1 row)

 users_visible
---------------
             0
(1 row)

ERROR:  permission denied to set role "postgres"
```

Вывод: пользователь A не читает и не изменяет данные B ни через SELECT/UPDATE/DELETE, ни
через INSERT; попытка повысить роль из подключения приложения отклонена; без контекста
API-роль не видит ничего.

---

## 3. B05: конкурентные запросы и начисления

Файл `backend/tests/b05-concurrency.integration.test.js` (3 теста).

1. **Двойная отправка одного `event_id` (DB, 8 параллельных соединений).**
   Все 8 делают `BEGIN; INSERT INTO claims(event_id,user_id,kind,content) …; COMMIT` с одним
   `event_id`. Результат: 1 успех, 7 × `23505` (`claims_event_id_key`); в таблице ровно одна
   строка; в `ledger` по этой заявке — 0 строк (заявка `pending`, баланс не меняется).
2. **Двойная запись в `ledger` по одному `claim_id` (DB, 8 соединений).**
   1 успех, 7 × `23505` (`ledger_claim_id_key`); `count(*)=1`, `sum(amount)` равна сумме один раз.
3. **HTTP-сценарий под ролью `ihvt_app`** (сервер запущен с `DATABASE_URL` = `ihvt_app`,
   без SMTP, вход — синтетические пользователи):
   - обычный пользователь на `POST /internal/claims/:id/approve` → `403`;
   - второй пользователь на `GET /v1/claims/:id` чужой заявки → `404`;
   - 8 одновременных `POST /v1/claims` с одним `eventId` → `[202, 409×7]` (`duplicate_event`),
     в БД одна заявка `pending`;
   - если у `pending`-заявки вручную выставить `amount=500`, `GET /v1/balance` остаётся
     `{watch:0, write:0}` (баланс считается только по `ledger`);
   - 4 одновременных `POST /internal/claims/:id/approve` (reviewer) → `[200, 409×3]`
     (`SELECT … FOR UPDATE` + проверка `status='pending'`), в `ledger` ровно 1 строка
     с суммой = длине текста, `GET /v1/balance` = `{watch:0, write:5}`;
   - отклонённая заявка (`reject`) → `decision=rejected`, `amount=0`, в `ledger` 0 строк,
     баланс не изменился.

---

## 4. Команда и вывод прогона

```
cd /opt/workspace/ih-vot-tak/backend
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55432/ihvt_test npm test
```

```
✔ password hashing and verification
✔ tokens are random and hash consistently
✔ credential input validation
✔ B05 DB: double event_id race — exactly one claim, the rest unique_violation
✔ B05 DB: double ledger write race for one claim_id — exactly one row
✔ B05 API: concurrent submit, concurrent approve, pending claims do not change balance
✔ reviewer TOTP and replay protection
✔ PostgreSQL: unique event, ledger uniqueness, transaction rollback, isolation
✔ B04 schema: RLS enabled on all per-user tables and app role is unprivileged
✔ B04: user A cannot read, update or delete B data (SELECT/UPDATE/DELETE per table)
✔ B04: ledger and security_audit are append-only for the application role
✔ B04: no context and foreign context see nothing (fail closed)
✔ B04: app role cannot change schema or bypass RLS
✔ B04: direct connection as ihvt_app (no SET ROLE) is bound by RLS
✔ B04: reviewer sees claims and ledger of others, plain user does not
✔ key rotation reads old ciphertext and writes new key version
✔ old key removal rejects old data but preserves rotated ciphertext
✔ incorrect new key and modified ciphertext fail closed
✔ AES GCM roundtrip and tamper rejection
✔ only loopback proxy can provide validated IP

ℹ tests 20
ℹ pass 20
ℹ fail 0
ℹ skipped 0
```

## 5. Границы доказательства

- Проверено только на локальной PostgreSQL 19 с синтетикой; staging- и production-база,
  VPS, TLS и реальные секреты не проверялись (это B02, B03, B06).
- Владелец таблиц (миграционная роль) RLS обходит — это ожидаемо. Требование к эксплуатации:
  API подключается только ролью `ihvt_app` (`DATABASE_URL`), владелец используется только
  для применения `schema.sql` и миграций.
- Контекст `app.user_id` / `app.auth_flow` выставляет доверенный сервер; RLS защищает от
  ошибок в запросах приложения и от прямого доступа роли без контекста. Компрометация самого
  серверного процесса даёт его права — это вне модели RLS.
- `auth_flow` во время пред-аутентификационных шагов видит строки `users`/`sessions`; это
  необходимо для входа/регистрации и ограничено одним запросом (транзакцией).
- Лимиты `auth_limits`/`request_limits` — глобальные, без RLS, персональных данных не хранят.
- Для повторного прогона нужна отдельная пустая БД с применённым `schema.sql`
  (тесты создают и удаляют собственные синтетические строки; `TEST_DATABASE_URL` — владелец
  таблиц, тесты переключаются на `ihvt_app` через `SET LOCAL ROLE`).

Закрытие B04–B05 относится только к этим двум блокерам. Решение GO/NO-GO принимается после
закрытия B01–B07.
