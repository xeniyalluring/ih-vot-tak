# IH VOT TAK: проверка GitHub Actions и допуск к пилоту

1. Скопируйте файлы в GitHub-репозиторий, сохранив `.github/workflows/postgres-restore.yml`.
2. Установите PyYAML и запустите `python check_workflow.py`.
3. Для расширенной статической проверки используйте `actionlint .github/workflows/postgres-restore.yml`.
4. Запустите workflow в GitHub Actions; только успешный запуск доказывает работоспособность CI на runner.
5. Заполните `QA_RUN_REPORT_TEMPLATE_RU.md` и `NO_GO_REMEDIATION_RU.md`.

Проверка Python подтверждает структуру и выбранные защитные настройки, но не заменяет actionlint или запуск CI. Права workflow ограничены `contents: read`.

Источники: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax ; https://github.com/rhysd/actionlint ; https://docs.github.com/actions/security-guides/security-hardening-for-github-actions
