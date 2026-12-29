# licgrep

Zero-dependency CLI на Node.js: определяет лицензию проекта по файлам `LICENSE` / `COPYING` / `NOTICE` и заголовкам `SPDX-License-Identifier` в исходниках, затем сверяет результат с `package.json`. Репортит несогласованность между проектами монорепо.

licgrep **не делает юридических выводов**. Он выдаёт вероятный SPDX-идентификатор с оценкой уверенности — либо `ambiguous: manual review required`, если текст не совпадает с эталоном достаточно чётко. Это не юридическая консультация.

## Установка

licgrep живёт в каталоге `projects/licgrep/` [монорепо opensource](https://github.com/baigalymsultan-cyber/opensource). Без runtime-зависимостей; нужен Node.js >= 18.

```sh
# Клонировать и запускать напрямую
git clone https://github.com/baigalymsultan-cyber/opensource
node opensource/projects/licgrep/bin/licgrep.js --help

# Или положить в PATH
cd opensource/projects/licgrep && npm link
licgrep --help
```

## Использование

```sh
licgrep                 # просканировать текущий каталог
licgrep ./packages      # другой корень рабочего дерева
licgrep --json          # машиночитаемый вывод
licgrep --quiet         # без вывода вообще — только exit-код, для CI
licgrep --errors-only   # показывать и учитывать только error-findings
licgrep --help
```

Пример вывода:

```
licgrep — license report for /work/app (1 project)

project: .
  LICENSE                  MIT              100%    license-file
  package.json             MIT              —       package.json
  src/cli.js               MIT              —       spdx-header

findings:
  [info] .: Apache-2.0 detected but no NOTICE file found

summary: 0 errors, 0 warnings, 1 info
```

### Что проверяется

| Проверка | Серьёзность |
|---|---|
| В проекте нет файла `LICENSE`/`COPYING` | error |
| Текст лицензии неоднозначен (ниже порога фингерпринта или несколько кандидатов) — `manual review required` | error |
| `package.json.license` не согласован с определённой лицензией | error |
| В `package.json` нет поля `license` или файл не парсится | warning |
| Несколько лицензионных файлов в одном проекте противоречат друг другу | warning |
| Заголовки `SPDX-License-Identifier` не согласованы с лицензионными файлами | warning |
| Разные проекты монорепо используют разные лицензии | info |
| Apache-проект без файла `NOTICE` | info |

### Exit-коды

- `0` — чисто, или только info-findings
- `1` — есть findings (error и warning по умолчанию; только error с `--errors-only`)
- `2` — ошибка запуска (несуществующий каталог, неизвестная опция)

### Пример для CI

```sh
licgrep --quiet || echo "есть замечания по лицензиям — исправьте до релиза"
```

## Распознаваемые лицензии

MIT, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, Apache-2.0, GPL-2.0, GPL-3.0, LGPL-2.1, LGPL-3.0, MPL-2.0, Unlicense, CC0-1.0, BSL-1.0.

Источники определения, по приоритету:

1. Текст лицензионного файла — `LICENSE*`, `LICENCE*`, `COPYING*`, `UNLICENSE*` (фингерпринт по эталонному тексту).
2. Заголовки `SPDX-License-Identifier:` в исходниках (`.js`, `.ts`, `.py`, `.go`, `.rs`, `.c`, `.sh` и др.).
3. Файлы `NOTICE*` — отмечаются как присутствующие, используются в Apache-проверке.
4. `package.json.license` — заявленное значение, сверяется с результатом детекции.

## Как работает определение

licgrep использует **фингерпринты, а не парсер**: для каждой поддерживаемой лицензии зашит набор дословных фрагментов её канонического текста. Перед сравнением текст нормализуется — приводится к нижнему регистру, схлопываются пробелы, удаляются кавычки и строки копирайт-заголовков. Совпадение требует ~90% фрагментов; близкие «родственники» разделяются клаузами «не должен содержать» (например, BSD-2-Clause против BSD-3-Clause, ISC против 0BSD).

## Ограничения

- **Фингерпринты, а не парсер.** Сильно отредактированные, переформатированные сверх нормализации или сокращённые тексты лицензий опускаются ниже порога уверенности и попадают в `ambiguous: manual review required`. Это сделано намеренно — licgrep не угадывает.
- **Текст, склеенный из двух лицензий, всегда ambiguous** — никогда «одна из них».
- **Никаких юридических выводов.** Определённый SPDX-id означает лишь, что текст похож на стандартную лицензию; он не говорит, что вы можете делать юридически. Не юрконсультация.
- **Без сети** — всё работает локально, без зависимостей, ничего не отправляется.
- SPDX-заголовки принимаются как заявленные значения; проверка — согласованность, а не доказательство.

## Разработка

```sh
cd projects/licgrep
npm test          # node --test, 60+ тестов
```

## Лицензия

MIT — см. [LICENSE](LICENSE).
