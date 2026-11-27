# Multi-stage OCI Dockerfile con usuario no-root y healthcheck HTTP 200
FROM python:3.14-slim AS builder

WORKDIR /app
COPY pyproject.toml requirements.txt ./
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.14-slim AS runtime

RUN groupadd --system sgcgroup && useradd --system --gid sgcgroup --create-home sgcuser
WORKDIR /app

COPY --from=builder /install /usr/local
COPY pyproject.toml alembic.ini .env.example ./
COPY src ./src
COPY alembic ./alembic

RUN mkdir -p /app/data && chown -R sgcuser:sgcgroup /app
USER sgcuser

ENV SGC_HOST=0.0.0.0
ENV SGC_PORT=8080
ENV SGC_DATABASE_URL=sqlite:////app/data/sgc_orgcharts.db

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health/live')" || exit 1

CMD ["python", "-m", "sgc_orgchart.ui.main", "--mode", "web"]
