# Project notes for Claude Code

- Naikworks is a React + TypeScript + Vite frontend with a Python + FastAPI backend. Use npm for the frontend and `.venv` for Python.
- Run `npm run dev` and `npm run api:dev` in separate terminals. Validate with `npm run build`, `npm run lint`, and `npm run api:test`.
- Keep the existing design system responsive in `src/App.css`; API calls are in `src/lib/api.ts` and feature UI is in `src/App.tsx`.
- Data Analyst tab: `src/DataAnalyst.tsx` + `src/lib/charts.ts` (Chart.js); backend `backend/services/data_analysis.py` (DuckDB sandbox, analyst/verifier agents, numeric fact check) and `backend/api/routes/datasets.py`. Keep the SQL sandbox restrictions and the fact check intact.
- Backend routes are in `backend/api/routes/`; extraction, AI calls, image processing, and PPTX creation are in `backend/services/`.
- Never commit `.env` or expose provider keys to the browser. Preserve upload limits, workspace scoping, and the warning about sending document content to the configured provider.
