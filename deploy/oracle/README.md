# Деплой на Oracle Cloud (Always Free) для демонстрации

Стек поднимает `frontend` (Next.js), `backend` (Rust API) и `caddy` (автоматический HTTPS), а ИИ работает через быстрый внешний OpenAI-compatible API (например, бесплатный тариф Groq или Google Gemini).

## 1. Подготовка Oracle Cloud VM

1. Создайте бесплатную VM на Ubuntu 22.04/24.04 (`VM.Standard.A1.Flex` или `VM.Standard.E2.1.Micro`).
2. В консоли Oracle Cloud (`Networking → Virtual Cloud Networks → Security Lists → Add Ingress Rules`) откройте порты:
   - TCP `80` (источник `0.0.0.0/0`)
   - TCP `443` (источник `0.0.0.0/0`)
   *(Порты `8081` и `3000` открывать наружу НЕ нужно.)*
3. Подключитесь по SSH и откройте `80`/`443` в фаерволе Ubuntu + установите Docker:

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save || true

curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
```

## 2. Перенос проекта и настройка `.env.oracle`

Скопируйте папку `psychoanalysis-trainer` на сервер (без `node_modules` и `.next`), перейдите в неё и создайте `.env.oracle`:

```bash
cp deploy/oracle/env.example .env.oracle
```

Узнайте публичный IP сервера и задайте в `.env.oracle`:
- `DOMAIN=<публичный-ip-через-дефис>.sslip.io` (например, `130-61-10-20.sslip.io`, либо свой домен)
- `NEXTAUTH_URL=https://<тот-же-домен>`
- `BACKEND_SERVICE_TOKEN` и `AUTH_SECRET` — две разные случайные строки (`openssl rand -hex 32`)
- `ADMIN_PASSWORD` — пароль администратора (от 12 символов)
- `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` — ключ бесплатного API (Groq или Google Gemini)

При обновлении уже работающего сайта `.env.oracle` менять не нужно.

## 3. Запуск

Перед первым запуском соберите библиотеку трудов Фрейда (нужна для страницы «Тексты Фрейда» и блока «Что писал Фрейд»; книги уже лежат в репозитории, интернет не нужен):

```bash
python3 freud-neural-draft/prepare_data.py
```

Файл `freud-neural-draft/data/freud-library.sqlite` подключается к контейнеру frontend только для чтения. Без него сайт работает, но эти два раздела сообщают, что библиотека не подключена.

```bash
docker compose -f compose.oracle.yml --env-file .env.oracle up -d --build
```

Через 1–2 минуты откройте `https://<ваш-домен>` — Caddy сам получит SSL-сертификат Let's Encrypt, создаст базы SQLite, загрузит 12 концепций и создаст аккаунт администратора.

*(Опционально) Если хотите перенести на сервер уже наработанные кейсы из `local-ai/data/backend.sqlite`, скопируйте файл в том `backend_data`:*

```bash
docker compose -f compose.oracle.yml cp ./local-ai/data/backend.sqlite backend:/app/data/backend.sqlite
docker compose -f compose.oracle.yml restart backend
```
