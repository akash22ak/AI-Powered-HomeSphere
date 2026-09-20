FROM python:3.12-slim

WORKDIR /app

# Build context is the project root (see docker-compose.yml), so we can reach
# both backend/ (for its dependencies + app package) and seed/ directly.
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend /app/backend
COPY seed /app/seed

WORKDIR /app/seed
CMD ["python3", "seed.py"]
