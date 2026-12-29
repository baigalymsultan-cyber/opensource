# mimescope

Определяет реальный тип файла по magic bytes — и помечает файлы, у которых расширение врёт.

Браузеры, почтовые шлюзы и пользователи доверяют расширениям, а расширения постоянно врут: `.exe`, переименованный в `.png`, проходит фильтры, `.docx`, который на самом деле zip, ломает парсеры. mimescope читает первые байты файла, сверяет их со встроенной таблицей сигнатур и сообщает, когда реальный тип расходится с расширением — с кодом выхода 1 для CI.

## Зачем

- **Безопасность**: расхождение заявленного и реального типа — классический приём маскировки вредоносных файлов. mimescope ловит его в CI или по требованию.
- **Отладка**: «этот .xlsx не открывается» — часто там HTML-страница ошибки или zip, а не книга Excel. Magic bytes не врут.
- **Без зависимостей**: таблица сигнатур встроена; ничего ставить не нужно, с машины ничего не уходит.

## Установка

Без зависимостей. Требуется Node.js >= 18.

```bash
npm install -g mimescope
# или запуск прямо из чекаута:
node bin/mimescope.js <file> [...]
```

## Использование

```bash
mimescope photo.png                  # проверка одного файла
mimescope *.pdf *.png                # проверка нескольких файлов
mimescope --all .                    # проверить все файлы каталога (рекурсивно)
mimescope --all . --json             # машиночитаемый вывод (CI)
```

### Пример

Каталог, в котором исполняемый файл переименован в `.png`:

```text
$ mimescope --all .
mimescope — 3 file(s) checked in /tmp/mstest

ok       db.sqlite — SQLite database (application/vnd.sqlite3)
MISMATCH photo.png — real type Windows executable (MZ) (application/x-msdownload), extension says .png
ok       sub/real.png — PNG image (image/png)

1 mismatch(es) — real type disagrees with extension
```

`--json`:

```json
{
  "target": "/tmp/mstest",
  "files": [
    {
      "file": "photo.png",
      "detected": {
        "id": "exe",
        "label": "Windows executable (MZ)",
        "ext": "exe",
        "mime": "application/x-msdownload"
      },
      "expected": "png",
      "mismatch": true
    }
  ],
  "summary": { "checked": 3, "mismatch": 1 }
}
```

### Распознаваемые форматы

| Формат | Расширение | MIME-тип |
|---|---|---|
| PNG-изображение | `png` | `image/png` |
| JPEG-изображение | `jpg` | `image/jpeg` |
| GIF-изображение | `gif` | `image/gif` |
| PDF-документ | `pdf` | `application/pdf` |
| ZIP-архив | `zip` | `application/zip` |
| Word-документ (OOXML) | `docx` | `application/vnd.…wordprocessingml.document` |
| Книга Excel (OOXML) | `xlsx` | `application/vnd.…spreadsheetml.sheet` |
| PowerPoint (OOXML) | `pptx` | `application/vnd.…presentationml.presentation` |
| GZIP-архив | `gz` | `application/gzip` |
| ELF-бинарник | `elf` | `application/x-elf` |
| WebAssembly-бинарник | `wasm` | `application/wasm` |
| MP4-видео | `mp4` | `video/mp4` |
| WAV / AVI / WebP (RIFF) | `wav` / `avi` / `webp` | по формату |
| База SQLite | `sqlite` | `application/vnd.sqlite3` |
| 7-Zip-архив | `7z` | `application/x-7z-compressed` |
| BZIP2-архив | `bz2` | `application/x-bzip2` |
| Java class-файл | `class` | `application/java-vm` |
| Исполняемый файл Windows | `exe` | `application/x-msdownload` |

ZIP-форматы Office распознаются **эвристически**: mimescope ищет в первых байтах ZIP имена записей с маркерами `word/`, `xl/` или `ppt/`. Zip, в котором просто лежит путь вроде `word/`, будет определён как Word-документ — это эвристика, а не разбор контейнера.

### Ограничения

Детекция намеренно быстрая и поверхностная; известные границы:

- **OOXML-эвристика** — проверка Office ищет маркеры `word/` / `xl/` / `ppt/` в именах сохранённых (stored) записей ZIP внутри окна снифа. Обычный zip, записи которого просто лежат в таком пути, определяется как Office-тип; docx со сжатыми (deflated) ранними записями может определиться как обычный zip.
- **ftyp-бренды** — ftyp-боксы различаются по major brand на смещении 8: `qt  ` → QuickTime movie, `isom`/`mp42`/`mp41`/`iso2` → MP4. Любой другой бренд определяется обобщённо как `ISO media (ftyp)` и никогда не даёт mismatch, даже если более точный тип (например, `.m4a`, `.avif`) существует.
- **java-class против Mach-O fat** — оба начинаются с `0xcafebabe`; Mach-O fat-бинарник определяется как Java class-файл.
- **Симлинки** — пропускаются при `--all`; симлинк никогда не снифается.
- **Окно 8 КиБ** — читаются только первые 8192 байта. Форматы, чьи отличительные байты лежат глубже, могут быть не распознаны.

### Коды выхода

| Код | Значение |
|---|---|
| `0` | все распознанные файлы соответствуют своим расширениям (неизвестные типы — не ошибка) |
| `1` | есть хотя бы один mismatch — CI должен упасть |
| `2` | ошибка использования (файлы не переданы, файл отсутствует, неизвестная опция) или файлы, которые не удалось прочитать (по каждому — строка `error`, без stack trace) |

Файлы без расширения или с неизвестным расширением помечаются как проверенные, но никогда не дают mismatch. Расширения-синонимы (`jpeg`/`jpg`, `gzip`/`gz`, `tiff`/`tif`, `html`/`htm`, `mpeg`/`mpg`, `yaml`/`yml`) считаются совпадающими. При `--all` файл, который не удалось прочитать (например, `EACCES`), даёт запись `error`, а запуск завершается с кодом `2` — отдельно от mismatch (`1`) и чистого прогона (`0`); остальные файлы проверяются как обычно.

## Как это работает

- Читает только первые 8 КиБ каждого файла — без полного чтения, ничего не отправляется в сеть.
- Сверяет байты со встроенной таблицей сигнатур, от специфичных к общим: ftyp-бренды на смещении 8 (`qt  ` → mov, `isom`/`mp42`/`mp41`/`iso2` → mp4, остальное — generic ftyp), теги формата на смещении 8 внутри RIFF-контейнеров, цифра уровня для BZIP2, маркеры Office внутри ZIP.
- `--all` рекурсивно обходит каталог, пропуская `.git`.

## Разработка

```bash
npm test        # node:test, без установки тестового фреймворка
```

Тесты создают каждый fixture-файл, записывая заголовки руками по спецификациям форматов — включая mismatch-кейсы (`.exe`, переименованный в `.png`) — и проверяют CLI дочерними процессами во временных каталогах.

## Лицензия

[MIT](../../LICENSE) — (c) 2026 Sultan Baigalym
