FROM node:24-bookworm-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src src
COPY public public
COPY desktop/io.moyu.Canvas.svg desktop/io.moyu.Canvas.svg
RUN npm run build:web

FROM python:3.12-slim
WORKDIR /app
RUN groupadd --system frock && useradd --system --gid frock frock \
    && install -d -m 0700 -o frock -g frock /data
COPY --from=frontend /app/dist-web dist-web
COPY server/app.py server/app.py
ENV FROCK_DATA=/data PYTHONUNBUFFERED=1
USER frock
EXPOSE 8080
CMD ["python", "server/app.py", "--bind", "0.0.0.0"]
