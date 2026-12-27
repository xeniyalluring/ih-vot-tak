# IH VOT TAK: протокол B03 — миграция MFA-секретов и отчёт сканера (учение на синтетике)

Дата: 27.12.2026. Окружение: локальная тестовая PostgreSQL 19.0 (`127.0.0.1:55432`),
отдельная база `ihvt_b03`, только синтетические данные.
Ключ шифрования генерировался в памяти сессии и в лог не выводился; значения секретов не выводятся нигде.

**Статус блокера B03: ОТКРЫТ.** Здесь проверена сама процедура на синтетических данных.
По матрице допуска B03 закрывается только прогоном на реальной базе (staging-дампе, см. B02):
без реальных данных и продовых ключей доказательства ноль открытых секретов нет.

## Что сделано

1. Создана отдельная база `ihvt_b03` со схемой `backend/schema.sql`.
2. Внесены синтетические данные: 2 пользователя с открытыми (plaintext) `mfa_secret`, 1 пользователь без MFA,
   1 запись `mfa_reissues` с открытым `secret`.
3. Preflight-счётчики из `backend/001_mfa_migration.sql` (только количества, без значений):
   `users_plaintext=2, users_encrypted=0, users_null=1, reissues_plaintext=1`.
4. `cd backend && CONFIRM_MFA_MIGRATION=YES DATABASE_URL=… MFA_ENCRYPTION_KEY=… node migrate-mfa.mjs`
   → `MFA secrets migrated and verified`.
5. `cd ops && npm install` (в `ops/package.json` уже объявлена зависимость `pg`) и
   `DATABASE_URL=… MFA_ENCRYPTION_KEY=… node check-mfa-secrets.mjs`
   → `{"table":"users","encrypted":2,"plaintext":0,"invalid":0}`,
     `{"table":"mfa_reissues","encrypted":1,"plaintext":0,"invalid":0}`,
     `PASS: all checked MFA values encrypted and decryptable`.

## Проверки

| Проверка | Ожидание | Факт |
|---|---|---|
| Preflight до миграции | 2 открытых секрета в `users`, 1 в `mfa_reissues` | так и есть |
| Миграция | все открытые секреты зашифрованы, контрольное расшифрование прошло | `MFA secrets migrated and verified` |
| Сканер после миграции | 0 plaintext, 0 invalid, PASS | `encrypted=2/plaintext=0/invalid=0`, `encrypted=1/plaintext=0/invalid=0`, PASS |
| Повторный запуск миграции | идемпотентно: секреты не портятся, PASS | PASS, `users_plaintext=0`, `reissues_plaintext=0` |
| Формат значений | все с префиксом ключа `v1:` | `distinct_key_ids=v1` |
| Отрицательный тест | сканер падает, если вернуть открытое значение | `plaintext=1` → `FAIL: unencrypted or invalid MFA values` |
| Секреты в логе | значений секретов и ключа в выводе нет | подтверждено: в логе только счётчики и таблица результатов |

## Что осталось для закрытия B03 (ресурс владельца)

- Реальная база: staging-дамп (B02) и боевой ключ шифрования `MFA_ENCRYPTION_KEY`
  (или `MFA_KEYS_JSON` при ротации) — без них миграцию на данных запускать нельзя.
- Перед миграцией на реальной базе: проверенная резервная копия и окно работ;
  после — отчёт `check-mfa-secrets.mjs` (счётчики) и тест входа/ротации MFA на тестовом пользователе.
