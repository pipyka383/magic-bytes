# node-media-pipeline

Практическая работа 4.2: безопасная загрузка файлов, magic bytes и медиа-пайплайн
(multer + sharp).

## Запуск

```bash
npm install
npm start
```

Сервер: http://localhost:3000

## Структура

```
utils/magicBytes.js     — определение JPEG/PNG/WebP по сигнатуре байтов
services/mediaService.js — sharp: rotate, превью 300x300, WebP до 1200 px, водяной знак
public/index.html       — форма загрузки и галерея
uploads/                — обработанные файлы и manifest.json (в .gitignore)
server.js               — маршруты Express и обработка ошибок
```

## API

- `POST /api/images` — `multipart/form-data`: `image`, `watermark` (до 30 символов),
  `quality` (30–95). Проверяет magic bytes, обрабатывает sharp, возвращает `201`.
- `GET /api/images` — список из `uploads/manifest.json` (новые сверху).
- `DELETE /api/images/:id` — удаляет запись и оба файла; `404`, если id не найден.

Лимит файла — 5 МБ (`413` при превышении).
