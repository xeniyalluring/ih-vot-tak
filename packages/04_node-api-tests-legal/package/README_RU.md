# IH VOT TAK: демонстрационный сервер начислений

Node.js 22+, без внешних зависимостей. Это **пилот**, не финансовый сервис и не производственная инфраструктура.

## Запуск

```bash
export ADMIN_TOKEN='replace-with-long-random-secret'
export USER_TOKENS_JSON='{"alice":"replace-with-alice-token","bob":"replace-with-bob-token"}'
export DATA_FILE='./data.json'
npm test
npm start
```

Примеры запросов (замените токены):

```bash
curl -X POST http://localhost:3000/v1/claims -H 'Authorization: Bearer replace-with-alice-token' -H 'Content-Type: application/json' -d '{"eventId":"example-event-1234","type":"WRITE","text":"Привет"}'
curl http://localhost:3000/v1/balance -H 'Authorization: Bearer replace-with-alice-token'
```

Ответ на создание заявки содержит `id`; оператор после **независимой проверки** отправляет POST `/internal/claims/{id}/approve` с административным токеном. Отклонение: `/reject`. Ставка демонстрационная 1 символ = 1 DEMO_KZT.

## Ограничения и безопасность

- Нельзя считать текст, присланный браузером, доказательством просмотра или авторства. WATCH требует серверных событий просмотра и подтверждения прав на контент; WRITE требует проверки уникальности и качества.
- Административный endpoint доступен в этой демоверсии по секретному токену. Для публикации перенести его в закрытую внутреннюю сеть, использовать MFA, роли и аудит.
- Файл JSON пригоден только для одного процесса, без параллельных инстансов. Для production заменить PostgreSQL: UNIQUE(event_id), транзакции, append-only ledger, ограничения доступа, резервное копирование.
- Не храните реальные персональные данные, платёжные реквизиты или деньги в этой версии. Токены только через переменные окружения, HTTPS через reverse proxy, rate limiting и мониторинг до публикации.
- Приём заявки не означает начисление. Повторная заявка с тем же eventId получает 409. Повторное решение по заявке получает 409.
- Нет автоматической проверки контента, JWT, Supabase, Kaspi, реального перечисления или RLS в этом сервере.
