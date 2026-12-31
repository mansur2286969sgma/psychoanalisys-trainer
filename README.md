
# Psychoanalysis Trainer

**A web simulator where psychology students interview an AI-driven virtual patient and build an evidence-based Freudian case analysis.**

[![CI](https://github.com/mansur2286969sgma/psychoanalisys-trainer/actions/workflows/ci.yml/badge.svg)](https://github.com/mansur2286969sgma/psychoanalisys-trainer/actions/workflows/ci.yml)

`v0.15.0-alpha` · Rust (Axum) + Next.js · English / Russian / Kazakh · [Changelog](CHANGELOG.md)

## Why

Psychology students analyse only a few cases per semester, and early interpretations are often shaped by confirmation bias: the novice notices only what fits a first impression. The trainer turns interpretation into a testable skill. Following Popper's critique of psychoanalysis, every hypothesis must be anchored in quotations, compared with an alternative explanation and paired with a question that could tell them apart. The AI plays the patient and asks Socratic questions; it never hands out ready-made interpretations.

## Features

- **Virtual patient with a state.** Trust and resistance change with the student's questions: open and empathic questions build trust, leading or rude ones raise resistance.
- **First session rehearsal.** A timed live conversation by voice (browser speech recognition and synthesis, with typing as a fallback); the patient starts speaking while the model is still writing, and the microphone reopens by itself. The patient may fall silent, cry, get angry or doubt the student; afterwards the student sees how they handled each difficult moment and how their self-rated anxiety changed.
- **Disclosure ladder.** Hidden details of the patient's story are shared only after the student earns enough trust.
- **Session review and supervisor's note.** After the interview, a chart shows how trust and resistance changed after each question, and a short supervisor's note says what helped, which question shut the patient down and what to try next.
- **Five-step analysis.** Concepts → quotations → hypothesis → alternative explanation → distinguishing question. Quotations can come from the case text or be marked directly in the dialogue with the patient.
- **Quote verification.** Quotations in the hypothesis are checked against the case text and the patient's actual words; invented quotes lose points.
- **Confidence calibration.** Students rate their confidence in each hypothesis; the history page shows a progress chart and whether they are systematically over- or under-confident.
- **What Freud wrote.** Feedback links each concept to a matching passage from 16 of Freud's works (public-domain English translations).
- **Ask Freud's texts.** Retrieval-augmented Q&A: a question in Russian, Kazakh or English is mapped to search terms, the best passages are found with SQLite full-text search, and the AI answers only from those passages with numbered citations. The AI never speaks as Freud and cannot invent quotes; without AI the page still shows the passages.
- **Socratic hints.** One guiding question per step, never an answer. Disabled in exam mode.
- **AI case generator** with teacher review before publishing, plus a rule-based expert system (8 rules) that works without any AI.
- **Teacher tools.** Case editor, review of student answers with a final score, the student's session chart, activity log.
- **Group analytics.** How closely AI scores match the teacher's final scores, how well-calibrated the group is, and which kinds of questions students ask the patient. An anonymized CSV export (student codes, scores, confidence, question styles; no names, emails or answer texts) supports research on the pilot.
- **Safety.** The model sees dialogue history from the database, not from the browser; replies are checked for leaks of hidden details; AI calls are rate-limited per user.
- **User suggestions.** Signed-in users with an email can send ideas, bug reports or case suggestions from any page; they are stored in the database with the author's email, and the admin marks them as handled.
- **Demo mode.** With `DEMO_ENABLED=true`, visitors can try the trainer as a student without signing up.

## Architecture

```mermaid
flowchart LR
  B[Browser] --> N[Next.js<br/>UI, auth, roles]
  N -->|service token| R[Rust / Axum API]
  R --> S[(SQLite)]
  R --> L{LLM provider}
  L --> G[Gemini API]
  L --> Q[Local Qwen3 8B<br/>via Ollama]
  L --> T[Offline templates]
```

The browser never talks to the Rust API directly: Next.js checks the session and role, then forwards requests with a server-side token. The LLM layer is behind one trait, so the model is a configuration choice. Without an API key the app still runs on templates and structural scoring.

## Run locally

Requirements: Node.js 22+, Rust (stable). Start the backend with `backend/run.ps1`, then `npm ci && npm run dev` in `frontend`. Full setup, environment variables and the API reference are in the Russian documentation below.

## Quality checks

Every push runs GitHub Actions:

- **Backend:** `cargo test` (unit and API tests) and `cargo clippy -D warnings`.
- **Frontend:** ESLint, TypeScript, unit tests and a production build.
- **End-to-end:** the real Rust API and Next.js server start together; scripted tests cover sign-in and access control, then a full student journey: a teacher publishes a case, a demo student talks to the patient, gets a supervisor's note and submits an analysis with a quote from the dialogue; a forged quote is rejected and teacher analytics update.
- **Real browser:** Chromium opens the site at desktop and phone width, signs in with the demo button, works through a case (asks the patient, marks a quote, requests the supervisor's note), and fails on JavaScript errors, hydration errors or horizontal scrolling on mobile.
- **Accessibility:** axe-core audits 16 screens against WCAG 2 A/AA; serious or critical issues fail the build.

Run locally: `cargo test` in `backend`; `npm test`, `npm run lint`, `npx tsc --noEmit` in `frontend`; with both servers running, `npm run test:auth` and `npm run test:e2e`.

## Roadmap

- **Now (alpha):** core training loop, AI patient with trust and resistance, quote verification, confidence calibration, Freud's texts with citations, teacher analytics, CI with end-to-end, browser and accessibility checks.
- **Next (beta):** a pilot with psychology teachers and students; a curated set of starter cases written together with psychologists; group accounts issued in advance by the teacher; collecting suggestions through the built-in form.
- **Then (1.0):** a scoring rubric agreed with psychology teachers, pilot results (AI–teacher agreement, calibration over time) published in this README, and a stable release.

## Disclaimer

An educational tool. All patients are fictional; the app does not diagnose real people, and Freud's theory is used as a historical framework for training interpretation, not as clinical guidance.

---

# Документация (RU)

## Локальная модель: кейсы на трёх языках и сайт

Готовая Qwen3 8B работает на NVIDIA GPU через Docker. Студент генерирует личный кейс
на странице `/cases/random`; администратор получает редактируемый черновик в форме создания.
Запуск: `.\local-ai\start.ps1` из корня, затем `npm run dev` из frontend, если сайт ещё не запущен.
Подробности: [инструкция локальной модели](local-ai/README.md).
Docker API использует порт 8082 и отдельный снимок базы; предыдущий режим запуска на 8081 описан ниже.


Учебное приложение: Next.js frontend и Rust/Axum backend. Оба сервиса работают только локально; данные Rust API и Prisma хранятся в SQLite.

## Запуск

Нужны Node.js 22+, npm, Rust/Cargo и Visual Studio Build Tools 2022 с workload **Desktop development with C++**, MSVC x64 и Windows 10/11 SDK. Для сборки Rust откройте **Developer PowerShell for VS 2022 (x64)**, чтобы `link.exe` и Windows SDK libraries были в окружении. Внешняя СУБД не нужна.

1. В Developer PowerShell x64 из корня проекта запустите backend:

	```powershell
	Set-Location .\backend
	.\run.ps1
	```

	При старте создаётся `backend.sqlite`, миграции применяются автоматически. Используются локальные шаблоны и проверка терминов. API: `http://localhost:8081`; проверка после входа через frontend: `http://localhost:3000/api/backend/health`.

2. В отдельном терминале запустите frontend:

	```powershell
	Set-Location .\frontend
	npm ci
	npm run dev
	```

	`predev` автоматически выполняет Prisma `db push` и загружает 12 концепций. Откройте `http://localhost:3000`.

В проекте два файла SQLite: `backend/backend.sqlite` для упражнений и `frontend/prisma/dev.db` для аккаунтов. Главная и справочник доступны гостю; практика требует входа. Переключатель ролей удалён.

Перед первым запуском настройте `frontend/.env.local`: случайный `AUTH_SECRET`, отдельный случайный `BACKEND_SERVICE_TOKEN` (каждый от 32 символов), `ADMIN_LOGIN`, `ADMIN_EMAIL` и уникальный `ADMIN_PASSWORD` (от 12 символов). Этот же `BACKEND_SERVICE_TOKEN` задайте в `backend/.env.auth`. Реальные env-файлы исключены из Git. После `npm run db:setup` выполните из frontend `npm run admin:create`. Пароль хранится в базе как bcrypt-хеш. Повторный запуск не меняет пароль; для смены задайте новый `ADMIN_PASSWORD` и выполните `npm run admin:create -- --reset-password`.

## Переменные окружения

Backend:

- `DATABASE_URL` — SQLite URL, по умолчанию `sqlite://backend.sqlite?mode=rwc` относительно папки `backend`.
- `BIND_ADDRESS` — адрес HTTP-сервера, по умолчанию `127.0.0.1:8081`.
- `AI_API_KEY` — секретный ключ провайдера, только на backend. Если пуст, используется локальный шаблонный генератор и проверка терминов.
- `AI_BASE_URL` — OpenAI-compatible API base URL, по умолчанию `https://api.openai.com/v1`.
- `AI_MODEL` — модель провайдера, по умолчанию `gpt-4o-mini`.
- `AI_JSON_MODE` — `1`, если провайдер умеет возвращать строгий JSON.
- `OLLAMA_MODEL`, `OLLAMA_NUM_GPU` — локальная модель и число слоёв на видеокарте (`auto` — решает Ollama).
- `RUST_LOG` — фильтр логов, например `info` или `debug`.

Frontend:

- `BACKEND_API_URL` — адрес Rust API только для сервера Next.js, по умолчанию `http://127.0.0.1:8081/api`.
- `BACKEND_SERVICE_TOKEN` — общий секрет двух серверов, не передаётся браузеру.
- `DATABASE_URL` — URL локальной Prisma SQLite, `file:./dev.db`.
- `SQLITE_DATABASE_URL` — URL SQLite для Prisma CLI; по умолчанию `file:./dev.db`.
- `AUTH_SECRET` — случайный секрет NextAuth-сессии, обязательно задайте собственный.
- `NEXTAUTH_URL` — по умолчанию `http://localhost:3000`.

Все значения и шаблоны находятся в `backend/.env.example` и `frontend/.env.example`. Реальный `AI_API_KEY` добавляйте только в `backend/.env`; он не передаётся во frontend.

## Навигация И Роли

Регистрация `/register` создаёт только студента, даже при подмене роли в запросе. Студент входит через `/login`. Администратор входит отдельно через `/admin/login` по логину и паролю: ему доступны создание кейсов и преподавательская панель. Старые demo-аккаунты с ролью teacher не получают административных прав.

Next.js проверяет сессию и актуальную роль в базе для страниц и API. Браузер обращается к `/api/backend/*`; Next.js сам устанавливает роль и student id из сессии. Rust принимает запросы только с серверным Bearer-секретом. Браузерные X-Role и X-Student-Id игнорируются. Частота входа, регистрации и демо-входа ограничена по адресу и логину. Перед публикацией настройте HTTPS и резервные копии; backend не открывайте напрямую наружу.

## Экспертная система и языки

Раздел `http://localhost:3000/expert` работает без Rust API, внешней LLM и API-ключа: серверный маршрут Next.js применяет версионированные правила к явно выбранным наблюдениям. Для него достаточно запустить frontend. Доступны 8 правил: сопротивление, вытеснение, повторение, перенос, работа сновидения, сгущение, смещение в сновидении и конфликт Я/Сверх-Я. База содержит определения, библиографические ссылки, альтернативные объяснения и вопросы для проверки. Условия правил — авторская учебная формализация исторической теории, не клинически валидированный инструмент и не буквальные алгоритмы Фрейда.

Для фактов предусмотрены значения «есть», «нет», «неизвестно». Правило применяется только при подтверждении всех обязательных фактов. Отсутствие данных не считается отрицательным наблюдением. Четыре учебных примера, база знаний, результаты и интерфейс доступны на русском, английском и казахском. Переключатель языка находится в шапке; выбор сохраняется в браузере. Старые авторские кейсы и ранее сохранённая обратная связь отображаются на языке оригинала; автоматический перевод пользовательских материалов не выполняется.

`GET /api/expert` возвращает версию, факты, правила и источники. `POST /api/expert` принимает, например:

```json
{"observations":[{"fact":"relationshipRepeat","value":"yes"},{"fact":"analystPattern","value":"yes"}],"hypothesis":"Возможен перенос"}
```

Ответ содержит `results` с основаниями срабатывания/несрабатывания правил. Необязательный `hypothesis` проверяется только на упоминание терминов применимых правил: `vocabulary.score` не оценивает смысл, отрицания или клиническое рассуждение. Полный перечень идентификаторов фактов доступен через GET. Некорректные и дублирующиеся факты отклоняются с HTTP 400.

Без `AI_API_KEY` используется шаблонная генерация с вариантами по концепции, языку и сложности; тема задаёт заголовок. Оценка не возвращает постоянные 72 балла: она считает покрытие терминов концепций кейса и явно сообщает об ограничениях. Заголовок `X-Language: ru|en|kk` задаёт язык новой обратной связи. Для глубокого разбора наблюдений используйте `/expert`.

Проверки frontend: `npm test`, `npm run lint`, `npx tsc --noEmit`. Проверки backend приведены ниже. Для параллельной проверки production-сборки при запущенном dev-сервере можно задать в PowerShell `$env:NEXT_BUILD_DIR='.next-validation'` и выполнить `node node_modules/next/dist/bin/next build --webpack`; временная папка исключена из Git.

## REST API Rust

### Обучение без API-ключа

В каталоге и случайном кейсе используется форма «концепции → цитаты из публичного описания → гипотеза → альтернатива → уточняющий вопрос». Черновик хранится в localStorage отдельно для каждого пользователя и кейса; его можно очистить. Сохранённую попытку можно скачать как JSON. Поиск и фильтры работают по названию/описанию, сложности и концепции.

Автоматический балл — проверка структуры, **не семантическая экспертиза**. До 40 баллов даёт совпадение выбранных концепций с преподавательской разметкой (лишние концепции уменьшают результат), по 20 — наличие текста гипотезы и выбор цитаты из кейса, по 10 — заполнение альтернативы и вопроса. Для текстовых полей проверяется наличие не менее 10 букв, а не смысл. Рубрика и выбранные цитаты сохраняются вместе с ответом. Отрицания, истинность, уместность аргументов и клиническая точность без модели не оцениваются.

Две ступени подсказок помогают отделить наблюдение от интерпретации и обратиться к определениям. После собственной попытки открываются материалы преподавателя: предыстория, конфликт, наблюдения и возможные интерпретации. Это один возможный разбор, а не единственно допустимый ответ. После попытки приватные поля кейса становятся учебным разбором для этого студента; не записывайте в них сведения, не предназначенные для учеников.

Преподаватель может оставить комментарий и необязательную итоговую оценку 0–100. Первоначальная автоматическая оценка сохраняется; прогресс использует итоговый балл преподавателя, если он задан. Проверка видна студенту в истории. Старые JSON-записи ответов совместимы, изменения схемы SQLite не требуются.

- `GET /api/cases/:id/learning` — публичные цитаты и, только после собственной попытки либо для преподавателя, `workedExample`.
- `POST /api/cases/:id/answers` — принимает `hypothesis` и необязательный `reasoning: {conceptIds, observationIndices, alternative, question}`. Без `reasoning` старый режим проверки терминов сохранён.
- `PUT /api/answers/:id/review` — только для преподавателя, тело `{comment, score}`; `score: null` оставляет комментарий без итогового балла.

`backend/run.ps1` задаёт `OFFLINE_ONLY=1`: внешние модели не вызываются, даже если в окружении присутствует API-ключ.

Все маршруты Rust, включая health, требуют `Authorization: Bearer <BACKEND_SERVICE_TOKEN>`. X-Role и X-Student-Id передаёт только сервер Next.js после проверки сессии. Для проверки работы из браузера после входа используйте `/api/backend/health` на frontend; токен браузеру не выдаётся.

- `GET /api/cases?concept=&difficulty=&source=` — список кейсов с фильтрами; студентам доступны только опубликованные кейсы.
- `POST /api/cases` — создание кейса преподавателем.
- `GET /api/cases/:id`, `PUT /api/cases/:id`, `DELETE /api/cases/:id` — чтение, обновление/публикация и удаление преподавателем.
- `POST /api/cases/generate` — генерация черновика `{ "topic", "concept", "difficulty" }`, без сохранения.
- `GET /api/cases/random-ai` — чтение случайного опубликованного или собственного AI-кейса; ничего не генерирует.
- `POST /api/cases/practice` — новый личный AI-кейс для студента; вход `{ "topic", "concept", "difficulty" }`. Не публикуется автоматически. Чужие личные кейсы недоступны.
- `POST /api/cases/:id/answers` — отправка `{ "hypothesis": "..." }`, в ответе сразу оценка ИИ.
- `GET /api/cases/:id/answers` — ответы преподавателю.
- `POST /api/cases/:id/patient-chat` — реплика пациенту в обычном диалоге, тело `{ "message" }`.
- `POST /api/live-sessions` — начать живую консультацию `{ "caseId", "anxietyBefore" }`; `POST /api/live-sessions/:id/finish` — закончить `{ "anxietyAfter" }`; `GET /api/live-sessions` — прошедшие.
- `POST /api/live-sessions/:id/say` — реплика в живой консультации. Ответ приходит построчно (NDJSON): `start` с трудным моментом, предложения `say` по мере готовности, затем `done` или `error`.
- `GET /api/answers/unreviewed` — для преподавателя: `counts` (число непроверенных ответов по кейсам) и `next` (самый давний из них).
- `GET /api/answers/mine` — история ответов вошедшего студента.
- `GET /api/progress` — прогресс студента по концепциям.
- `GET /api/health` — проверка доступности backend.
- `GET /api/concepts` — справочник концепций для формы преподавателя.

Системные промпты находятся в `backend/prompts`. Невалидный JSON от ИИ вызывает одну повторную попытку, после чего API возвращает понятную ошибку.

## Проверки И Сборка

```powershell
cd backend
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo build
```

Интеграционные тесты используют SQLite in-memory и `MockProvider`.

Backend сообщает версию и режим генерации через защищённый `/api/health`. Если он старее сайта и не знает запроса, сайт просит его пересобрать. Старые оценки 72 не переписываются; отправьте новый ответ для новой оценки. `backend/run.ps1` использует порт 8081 и отдельное имя `target/debug/trainer-live.exe`, переиспользуя зависимости сборки для экономии диска. Перед повторной сборкой остановите запущенный backend. Для нового кейса нужна хотя бы одна концепция.

При запущенных frontend и backend команда `npm run test:auth` из frontend проверяет регистрацию только студентов, вход администратора, запрет доступа гостям, подмену роли и идентификатора, CSRF origin и изоляцию истории. Она создаёт временного студента и удаляет его после проверки; `ADMIN_PASSWORD` нужен в локальном окружении.

## Нейросетевой Docker-прототип Фрейда

В `freud-neural-draft/` находится отдельная символьная GRU на PyTorch CPU, обучаемая с нуля
на двух открытых историях болезни Фрейда (английский перевод). Прототип не подключён к интерфейсу.

Для сборки и полной проверки при запущенном Docker Desktop:

```powershell
Set-Location 'D:\Desktop\AiSana\psychoanalysis-trainer\freud-neural-draft'
.\VERIFY.ps1
```

Скрипт собирает образ `freud-neural-draft:cpu`, обучает модель и генерирует текст в новом контейнере.
Веса остаются в `freud-neural-draft/models/model.pt`, пример генерации — в
`freud-neural-draft/data/generated-case.json`, логи — в `freud-neural-draft/verification/`.
Инструкции и ограничения качества: [README прототипа](freud-neural-draft/README.md).
Фактические результаты проверки: [VERIFICATION.md](freud-neural-draft/VERIFICATION.md).
