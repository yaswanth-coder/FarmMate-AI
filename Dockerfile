FROM python:3.12-slim
RUN apt-get update && apt-get install --no-install-recommends -y libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY backend/ /app/backend/
COPY frontend/out/ /app/frontend/out/
RUN useradd -m -u 10001 farmmate && mkdir -p /app/backend/private && chown -R farmmate /app/backend/private
USER farmmate
ENV PYTHONDONTWRITEBYTECODE=1
EXPOSE 8000
CMD ["sh","-c","python -m alembic upgrade head && exec python -m uvicorn main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
