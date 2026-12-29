# Open Source · baigalymsultan-cyber

Практичные инструменты для разработчиков и переиспользуемые скиллы для агентов — минимум зависимостей, максимум пользы. Каждый проект: тесты, CI, лицензия MIT и честная документация на английском и русском.

[English](#catalog-1) · [Русский](#каталог)

## Каталог

| Проект | Что это | Тип | Тесты |
|---|---|---|---|
| [FileWisp](projects/FileWisp/) | Передача файлов из браузера в браузер через WebRTC. Без аккаунтов, без хранения, без следов. Опциональный пароль (AES-256-GCM), QR/ссылка, проверка целостности по SHA-256 для каждой части. Отправитель может отменить передачу, получатель получает уведомление, отмена — терминальный статус. | Веб-приложение (статика) | 58 |
| [converthut](projects/converthut/) | Офлайн-конвертер в одном файле: JSON / NDJSON / CSV / TSV / YAML-подмножество. Ничего не покидает вкладку. Вывод в YAML, конвертация по Ctrl/Cmd+Enter, live region-статусы для скринридеров. | Веб-приложение (один файл) | 47 |
| [redactlet](projects/redactlet/) | Офлайн-редактор в одном файле: маскирует email, IP, UUID, номера карт (Luhn), API-ключи и свои regex-паттерны перед вставкой текста куда-либо. Fallback буфера обмена, кнопка Reset, контраст AA. | Веб-приложение (один файл) | 45 |
| [envetch](projects/envetch/) | CLI сканирует исходники и конфиги и генерирует безопасный `.env.example` с плейсхолдерами — реальные секреты не копируются никогда. | CLI (Node ≥18) | 17 |
| [gitnope](projects/gitnope/) | CLI-аудит `.gitignore`: отслеживаемые файлы под правилами игнора, мёртвые и избыточные правила — матчер с семантикой git(5), `--json` для CI. | CLI (Node ≥18) | 38 |
| [tododebt](projects/tododebt/) | Zero-dependency CLI-аудит маркеров TODO/FIXME/HACK/XXX как политики долга: требует issue/владельца у маркера, измеряет возраст через `git blame`, не ловит строки в литералах. `--json` и GitHub-аннотации для CI. | CLI (Node ≥18) | 112 |
| [licgrep](projects/licgrep/) | Zero-dependency CLI по фингерпринтам LICENSE/COPYING/NOTICE и SPDX-заголовков определяет лицензию проекта, сверяет с `package.json` и помечает неоднозначный или изменённый текст лицензии для ручной проверки. Не юрконсультация. | CLI (Node ≥18) | 91 |
| [mimescope](projects/mimescope/) | CLI определяет реальный тип файла по magic bytes и ловит расширения, которые лгут (переименованный `.exe` больше не «.png»). Режим `--all` для CI. | CLI (Node ≥18) | 23 |
| [prepubcheck](skills/prepubcheck/) | Скилл для агентов + CLI, которые проверяют репозиторий перед публикацией: вероятные секреты, гигиена, отсутствие README/LICENSE/CI. | Скилл + CLI | 27 |
| [skilldoctor](skills/skilldoctor/) | Скилл для агентов + zero-dependency CLI, валидирующий каталог `SKILL.md` по переносимой спецификации Agent Skills: правила front matter, ссылки в теле, YAML-подмножество. | Скилл + CLI | 66 |

## Скиллы

| Скилл | Когда использовать |
|---|---|
| [deep-research](skills/deep-research/) | Вопрос требует отчёта с источниками и проверкой фактов: скоуп → сбор источников → верификация утверждений → синтез. |
| [demolab](skills/demolab/) | Гипотезу нужно быстро проверить воспроизводимым прототипом и получить вердикт, а не продукт. |
| [codebase-guardrails](skills/codebase-guardrails/) | Перед изменениями в кодовой базе с постоянными инвариантами: зафиксировать запретные зоны, неизменяемую семантику и ворота верификации. |
| [api-provider-safety](skills/api-provider-safety/) | Работа с пользовательскими API-провайдерами: гигиена креденшелов, разбор 401/403, капризы WAF, ограничение хостов. |

## Структура

```
projects/   # самостоятельные приложения и CLI, у каждого свои тесты и CI
skills/     # переиспользуемые скиллы агентов (SKILL.md + скрипты + проверки)
.github/    # CI репозитория: запускает тесты всех проектов
```

## Разработка

```bash
git clone https://github.com/baigalymsultan-cyber/opensource.git
cd opensource
for d in projects/FileWisp projects/converthut projects/redactlet projects/envetch projects/gitnope projects/mimescope projects/tododebt projects/licgrep skills/prepubcheck skills/skilldoctor skills/deep-research skills/demolab skills/codebase-guardrails skills/api-provider-safety; do npm test --prefix "$d" || exit 1; done
```

CI (GitHub Actions) запускает тест-скрипт каждого найденного `package.json` на Node 18/20/22 и падает при любой красной сюите.

## Принципы

- **Честные ограничения вместо маркетинга.** Каждый README говорит, чего инструмент не умеет.
- **Ноль runtime-зависимостей** для CLI, где возможно; встроенный `node:test`.
- **Конфиденциальное не покидает вашу машину** в браузерных инструментах; телеметрии нет нигде.
- **Двуязычность по умолчанию.** EN + RU документация синхронизируется по каждому проекту.

## Участие и безопасность

См. `CONTRIBUTING.md` и `SECURITY.md` каждого проекта. Общие issues репозитория тоже приветствуются.

## Лицензия

MIT — см. [LICENSE](LICENSE). У каждого проекта свой файл лицензии с указанием автора.
