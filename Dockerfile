FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --no-create-home pixel

COPY alembic.ini index.html ./
COPY backend ./backend
COPY css ./css
COPY js ./js

USER pixel
EXPOSE 8080
CMD ["python", "-m", "waitress", "--listen=0.0.0.0:8080", "--max-request-header-size=16384", "--max-request-body-size=65536", "--channel-timeout=30", "--call", "backend.app:create_app"]
