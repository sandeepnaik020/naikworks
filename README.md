# Naikworks

Naikworks pairs the existing React + TypeScript + Vite interface with a Python + FastAPI backend. It creates AI-powered summaries, editable PowerPoint decks, and Instagram-ready generated images. The backend persists creation history using SQLAlchemy; PostgreSQL is supported, with SQLite as a no-setup local development option.

## Configure the AI providers

The workspace already has a local `.env` template. For **summaries and presentation writing**, create a Groq account, create an API key at [console.groq.com/keys](https://console.groq.com/keys), and paste it into `GROQ_API_KEY` in that local file. Groq offers a rate-limited free developer tier, but it still requires your own account/key and is subject to provider quotas and terms. `AI_PROVIDER=groq` and `GROQ_TEXT_MODEL=openai/gpt-oss-20b` are the defaults; the model can be changed to one enabled for your account. Alternatively set `AI_PROVIDER=openai`, `OPENAI_API_KEY`, and `OPENAI_TEXT_MODEL`.

For **image generation and optional AI presentation cover art**, this project currently uses OpenAI’s image API, which requires a separate `OPENAI_API_KEY` and may incur charges. A free Groq text key does not enable image generation. No supported hosted LLM or image provider can be used anonymously without credentials; keys are never sent to the browser. Without a key, generation endpoints return a clear configuration error rather than a fake result.

After saving `.env`, restart the API process so the new key and provider settings load. Do not send API keys in chat or commit `.env`.

## Run locally

Install backend dependencies into the workspace virtual environment once:

```sh
.venv/bin/python -m pip install -r requirements.txt
```

Start the API in one terminal:

```sh
npm run api:dev
```

Start Vite in another terminal:

```sh
npm run dev
```

The frontend proxies `/api` to FastAPI on port 8000. API health and interactive endpoint documentation are available at `/api/v1/health` and `/docs` on the API server.

## PostgreSQL

The default `.env.example` uses local SQLite so the app and tests can start without another service. To use PostgreSQL, set `DATABASE_URL` in `.env`, for example:

```text
postgresql+psycopg://USER:PASSWORD@localhost:5432/naikworks
```

Create the database first and use a database account with only the permissions the app needs. The current schema is created automatically at API startup; production deployments should use versioned Alembic migrations.

## Features and API

- `POST /api/v1/summaries` — summarize uploaded PDF, DOCX, PPTX, TXT, Markdown, or CSV files and/or pasted text; returns headings, takeaways, and bullets.
- `GET /api/v1/summaries/{id}/download?format=txt|pdf` — download a generated summary.
- `POST /api/v1/presentations` — create a themed, editable PPTX from a topic, slide count, style, and optional reference files. An optional AI cover image makes an additional image-generation call.
- `GET /api/v1/presentations/{id}/download` — download the PPTX.
- `POST /api/v1/images` — generate a minimalist, cinematic, vintage, moody, luxury, Pinterest-inspired, film, or editorial image at 1:1, 4:5, or 9:16.
- `GET /api/v1/images/{id}/preview` and `/download` — preview or download generated PNG files.
- `GET /api/v1/history` — list creations scoped to this browser’s workspace ID.

Files are size-limited, document archives are checked before extraction, and uploads are processed in memory rather than retained. Generated files and history remain on the configured backend/database. Browser workspaces are anonymous and session-scoped, not account authentication. Before public deployment, add user authentication, rate limiting, database migrations, retention controls, HTTPS, and production storage/backup policies.

## Tests and checks

```sh
npm run api:test
npm run build
npm run lint
```

Tests exercise extraction, PDF/TXT downloads, valid PPTX construction and download, image processing, history, validation, and provider error handling. AI provider calls are patched in tests; test runs do not consume image or LLM credits. Live provider integration requires your own key.

## Main modules

- `src/App.tsx`, `src/App.css` — existing Naikworks design, extended with real API-backed controls
- `src/lib/api.ts` — browser API client and session-scoped downloads
- `backend/main.py` — FastAPI app, lifecycle, CORS, and API routes
- `backend/api/routes/` — summaries, presentations, image generation, history, and health endpoints
- `backend/services/` — OpenAI calls, PDF/DOCX/PPTX extraction, PPTX creation, and generated-file storage
- `backend/core/` — environment settings, SQLAlchemy engine, and workspace-session validation
