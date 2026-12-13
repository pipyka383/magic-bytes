'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const multer = require('multer');

const { detectImageFormat } = require('./utils/magicBytes');
const { processImage, MediaError } = require('./services/mediaService');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const MANIFEST_PATH = path.join(UPLOADS_DIR, 'manifest.json');
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1
  }
});

app.use(express.static(PUBLIC_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));

async function readManifest() {
  try {
    const raw = await fs.readFile(MANIFEST_PATH, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('Не удалось прочитать manifest.json:', err.message);
    return [];
  }
}

async function writeManifest(items) {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(items, null, 2), 'utf8');
}

// POST /api/images — загрузка, проверка magic bytes и обработка sharp
app.post('/api/images', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Файл не передан. Используйте поле "image".' });
    }

    const format = detectImageFormat(req.file.buffer);
    if (!format) {
      return res.status(400).json({ error: 'Файл не является допустимым изображением' });
    }

    const processed = await processImage(req.file.buffer, {
      watermarkText: req.body.watermark,
      quality: req.body.quality
    });

    const record = {
      id: processed.id,
      format,
      width: processed.width,
      height: processed.height,
      sizeOriginal: processed.sizeOriginal,
      sizeProcessed: processed.sizeProcessed,
      savedPercent: processed.savedPercent,
      thumbUrl: processed.thumbUrl,
      fullUrl: processed.fullUrl,
      createdAt: new Date().toISOString()
    };

    const items = await readManifest();
    items.unshift(record);
    await writeManifest(items);

    return res.status(201).json(record);
  } catch (err) {
    return next(err);
  }
});

// GET /api/images — список из manifest.json (новые сверху)
app.get('/api/images', async (req, res, next) => {
  try {
    res.json(await readManifest());
  } catch (err) {
    next(err);
  }
});

// DELETE /api/images/:id — удаление записи и обоих файлов
app.delete('/api/images/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      return res.status(404).json({ error: 'Изображение не найдено' });
    }

    const items = await readManifest();
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Изображение не найдено' });
    }

    items.splice(index, 1);
    await writeManifest(items);

    await fs.rm(path.join(UPLOADS_DIR, `${id}-thumb.webp`), { force: true });
    await fs.rm(path.join(UPLOADS_DIR, `${id}-full.webp`), { force: true });

    return res.json({ deleted: true, id });
  } catch (err) {
    return next(err);
  }
});

// Обработчик ошибок Express (обязательно 4 аргумента)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Файл превышает лимит 5 МБ' });
    }
    return res.status(400).json({ error: 'Ошибка загрузки: ' + err.code });
  }

  if (err instanceof MediaError) {
    return res.status(err.status).json({ error: err.message });
  }

  console.error(err);
  return res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

async function start() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });

  app.listen(PORT, () => {
    console.log(`Сервер запущен: http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
