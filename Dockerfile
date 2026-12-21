# --- 1. build the React app ---
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- 2. Python app ---
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY app ./app
COPY evals ./evals
COPY scripts ./scripts
COPY --from=web /web/dist ./frontend/dist
ENV PATH="/app/.venv/bin:$PATH" PORT=8000
EXPOSE 8000
# One worker: the SQLite file and in-process MCP session manager are single-process by design.
# With Postgres (DATABASE_URL) you can raise --workers.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
