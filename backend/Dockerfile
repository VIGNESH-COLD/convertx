FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DEBIAN_FRONTEND=noninteractive

# Install real conversion engines & native libs
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libreoffice-writer \
    libreoffice-calc \
    libreoffice-impress \
    pandoc \
    imagemagick \
    poppler-utils \
    p7zip-full \
    unrar-free \
    libmagic1 \
    libcairo2 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libheif-dev \
    libheif-examples \
    fonts-dejavu-core \
    fonts-liberation \
    ghostscript \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Relax ImageMagick policy for PDF reading where safe (no coder exec)
RUN if [ -f /etc/ImageMagick-6/policy.xml ]; then \
      sed -i 's/rights="none" pattern="PDF"/rights="read|write" pattern="PDF"/g' /etc/ImageMagick-6/policy.xml; \
    fi

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Create non-root runtime user for safer file handling
RUN useradd -m -u 1001 convertx && \
    mkdir -p /app/convertx_data/storage /app/convertx_data/tmp && \
    chown -R convertx:convertx /app

USER convertx

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD sh -c 'curl -f http://localhost:${PORT:-8000}/health || exit 1'

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
