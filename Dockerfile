FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend.py integrations.py aws_export.py .
COPY dist/index.html dist/ui.css dist/finance.js dist/desk.js ./dist/
USER 10001
EXPOSE 8000
CMD ["python","-m","uvicorn","backend:app","--host","0.0.0.0","--port","8000"]
