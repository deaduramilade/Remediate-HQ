FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
RUN useradd --system --uid 10001 rhq && mkdir -p /var/lib/remediatehq/private && chown rhq /var/lib/remediatehq/private
USER rhq
EXPOSE 8000
# Secrets are injected at runtime via environment variables; nothing is baked into the image.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
