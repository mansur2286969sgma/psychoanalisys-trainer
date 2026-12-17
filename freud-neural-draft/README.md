# Freud Neural Draft

Самостоятельный эксперимент внутри psychoanalysis-trainer, без изменения Rust/Next.js.
Символьная GRU (PyTorch, CPU) обучается с нуля продолжать текст историй болезни.
Это технический прототип генерации: после пяти эпох текст ещё не является связным учебным кейсом.
Не использовать результат для диагностики или как подлинный текст Фрейда. Возможны заимствованные фрагменты.

## Данные

В корпус входят подлинные тексты Зигмунда Фрейда (public domain, Project Gutenberg, перевод на английский):

1. *Selected papers on hysteria and other psychoneuroses* (`#75132`, перевод A. A. Brill) — все 10 глав: 2 клинические истории болезни (*Lucy R.*, *Elisabeth v. R.*) и 8 научных статей (1893–1908).
2. *The Interpretation of Dreams* (`#66048`, 1900, перевод A. A. Brill).
3. *Three Contributions to the Theory of Sex* (`#14969`, 1905, перевод A. A. Brill).
4. *Totem and Taboo* (`#41214`, 1913, перевод A. A. Brill).
5. *Dream Psychology: Psychoanalysis for Beginners* (`#15489`, 1920, перевод M. D. Eder).
6. *A General Introduction to Psychoanalysis* (`#38219`, 1920, перевод G. Stanley Hall — цикл лекций).
7. *Group Psychology and the Analysis of the Ego* (`#35877`, 1921, перевод James Strachey).

Всего: **16 произведений (629 783 слова)**. Перевода на русский и современных клинических рекомендаций в корпусе нет.
Gutenberg указывает public domain in the USA; полные условия сохранены в исходных файлах (`data/freud-75132.txt` и `data/books/freud-*.txt`).
Вне США условия использования зависят от местного законодательства.

`prepare_data.py` собирает:
- `data/cases.jsonl` и `data/freud-corpus.jsonl` — корпус в формате JSONL для обучения/анализа;
- `data/freud-library.sqlite` — базу SQLite с таблицами `works`, `chunks` (2 306 фрагментов) и полнотекстовым индексом `chunks_fts` (FTS5);
- `data/source.json` — манифест источников с SHA-256.

## Запуск в Docker (PowerShell)

Нужен запущенный Docker Desktop с Linux containers. Команды выполняются из папки прототипа:

```powershell
Set-Location 'D:\Desktop\AiSana\psychoanalysis-trainer\freud-neural-draft'
New-Item -ItemType Directory -Force -Path models,data | Out-Null
docker build -t freud-neural-draft:cpu .
if ($LASTEXITCODE -ne 0) { throw 'Docker build failed' }
docker run --rm --network none --mount "type=bind,source=$($PWD.Path)\models,target=/app/models" --mount "type=bind,source=$($PWD.Path)\data,target=/app/data" freud-neural-draft:cpu
if ($LASTEXITCODE -ne 0) { throw 'Training failed' }
docker run --rm --network none --mount "type=bind,source=$($PWD.Path)\models,target=/app/models,readonly" --mount "type=bind,source=$($PWD.Path)\data,target=/app/data" freud-neural-draft:cpu python predict.py --prompt 'The patient ' --length 800 --output /app/data/generated-case.json
if ($LASTEXITCODE -ne 0) { throw 'Prediction failed' }
```

Default CMD запускает train.py: 5 эпох по 150 случайных батчей, seed 42, два CPU-потока.
Каждая эпоха печатает loss и точность следующего символа на обучении и валидации.
Вес модели сохраняется в models/model.pt, метрики — в models/model.metrics.json.
Обе папки смонтированы с хоста: удаление контейнера не удаляет результаты.
Первый build скачивает CPU-версию PyTorch; это не CUDA-образ, но сам PyTorch имеет заметный размер.

Более долгое обучение (перезаписывает текущие веса, начинает с нуля):

```powershell
docker run --rm --network none --mount "type=bind,source=$($PWD.Path)\models,target=/app/models" --mount "type=bind,source=$($PWD.Path)\data,target=/app/data" freud-neural-draft:cpu python train.py --epochs 20 --steps 300
```

## Добавление будущих кейсов

Добавляйте отдельные строки JSON в data/cases.jsonl. Пример схемы:

```json
{"id":"author-case-001","author":"Author","source":"source reference","language":"en","title":"Case title","text":"Full case history..."}
```

Обязателен непустой text; остальные поля сохраняют происхождение. На каждый текст нужно больше
485 символов при стандартной длине окна. Пользовательский файл можно выбрать через --data /app/data/custom.jsonl.
prepare_data.py перезаписывает cases.jsonl двумя исходными кейсами: не вызывайте его после ручного расширения файла.
Для других психологов нужны отдельные разрешённые, обезличенные материалы; реальная база данных пока не подключена.
После добавления данных повторите обучение. Стиль автора сейчас не выбирается; для этого потребуется
разметка и условная модель. Русские материалы также требуют переобучения и русского prompt.

## Как понимать метрики

Первые 80% каждого текста идут в обучение, последние 20% — в валидацию. Окна не пересекают границу.
Алфавит строится только на обучении; неизвестные символы валидации получают отдельный UNK.
Валидационные батчи фиксированы между эпохами. Accuracy измеряет угаданные символы, а не качество кейса.
Два текста не позволяют оценить обобщение на новых пациентах или авторах. На большом корпусе нужен
отдельный набор целых кейсов для оценки, проверка заимствований и экспертная оценка связности.

## Файлы

- model.py — embedding, GRU, линейный слой.
- train.py — обучение, проверка, сохранение весов и метрик.
- predict.py — загрузка весов, генерация по prompt, необязательный JSON-экспорт.
- prepare_data.py — извлечение двух глав, сохранение происхождения.
- requirements.txt, Dockerfile, .dockerignore — сборка CPU-образа.
- VERIFY.ps1 — build, train и predict с остановкой при ошибке и логами в verification/.
- VERIFICATION.md — что фактически проверено в этой сессии.

Команда python predict.py требует существующий model.pt. Одинаковые seed и параметры воспроизводят
результат в одной среде; разные платформы и версии библиотек могут дать небольшие различия.
