# Naikworks

Naikworks pairs the existing React + TypeScript + Vite interface with a Python + FastAPI backend. It creates AI-powered summaries, editable PowerPoint decks, and Instagram-ready generated images. The backend persists creation history using SQLAlchemy; PostgreSQL is supported, with SQLite as a no-setup local development option.

## Configure the AI providers

The workspace already has a local `.env` template. For **summaries and presentation writing**, create a Groq account, create an API key at [console.groq.com/keys](https://console.groq.com/keys), and paste it into `GROQ_API_KEY` in that local file. Groq offers a rate-limited free developer tier, but it still requires your own account/key and is subject to provider quotas and terms. `AI_PROVIDER=groq` and `GROQ_TEXT_MODEL=openai/gpt-oss-20b` are the defaults; the model can be changed to one enabled for your account. Alternatively set `AI_PROVIDER=openai`, `OPENAI_API_KEY`, and `OPENAI_TEXT_MODEL`.

For **image generation and optional AI presentation cover art**, Naikworks uses OpenAI's image API when `OPENAI_API_KEY` is set (may incur charges). Without it, `IMAGE_PROVIDER=auto` falls back to the free, no-key [Pollinations](https://pollinations.ai) service, so image prompts are sent to that third party. Keys are never sent to the browser.

Long documents are fitted to the provider's per-request token limit (`AI_TOKEN_BUDGET`, auto = 8,000 for Groq's free tier) by sampling excerpts from the start, middle, and end, so large PDFs still summarize instead of failing.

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

## Performance

- AI cover image and slide text are generated concurrently (wait = slower of the two, not the sum).
- Uploaded files are extracted in parallel worker threads.
- PDF extraction stops once the AI's text budget is reached.
- AI clients are cached so HTTP connections are reused across requests.
- AI calls use JSON mode with one automatic retry on malformed output.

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
