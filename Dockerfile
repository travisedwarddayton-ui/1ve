FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    ONE_VE_DB=/data/1ve.db

WORKDIR /app

# Install dependencies first for efficient layer caching
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Copy application code
COPY . .

# Ensure data directory exists
RUN mkdir -p /data

VOLUME ["/data"]

EXPOSE 8112

CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8112"]
