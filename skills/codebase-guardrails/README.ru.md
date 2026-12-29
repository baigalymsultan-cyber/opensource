# codebase-guardrails

Фиксирует постоянные инварианты кодовой базы — жёсткие запреты, неизменяемую
семантику, закрытые работы, воркфлоу-гейты проверки — в `GUARDRAILS.md`,
которое каждая задача в этом репозитории читает до планирования. Обобщено из
продакшн-ERP гардрейлов, где переписывание проведённой финансовой истории
недопустимо.

## Содержимое

- `SKILL.md` — триггеры, воркфлоу, разобранный пример, антипаттерны.
- `TEMPLATE-GUARDRAILS.md` — скелет файла, который кладётся в любой репозиторий.
- `scripts/validate_template.mjs` — структурный валидатор любого `GUARDRAILS.md`
  (коды выхода 0/1/2; `--strict` дополнительно отвергает незаполненные плейсхолдеры).
- `tests/` — 8 node:test кейсов над валидатором.

## Попробовать

```bash
node scripts/validate_template.mjs TEMPLATE-GUARDRAILS.md            # OK (скелет)
node scripts/validate_template.mjs TEMPLATE-GUARDRAILS.md --strict   # FAIL: плейсхолдеры
node --test tests/
```

## Внедрение

1. Скопируйте `TEMPLATE-GUARDRAILS.md` в корень целевого репозитория как `GUARDRAILS.md`.
2. Заполните его вместе с владельцем (или по ADR и истории issue).
3. Проверьте: `node scripts/validate_template.mjs GUARDRAILS.md --strict`.
4. Пошлите на файл в CONTRIBUTING.md и в каждом таск-брифе, затрагивающем репозиторий.

## Лицензия

MIT — см. [LICENSE](../../LICENSE) в корне репозитория.
