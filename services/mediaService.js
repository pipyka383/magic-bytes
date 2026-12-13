'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { detectImageFormat } = require('../utils/magicBytes');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

class MediaError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function escapeXml(str) {
  return String(str).replace(/[&<>'"]/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&apos;',
    '"': '&quot;'
  }[ch]));
}

function normalizeWatermark(text) {
  if (typeof text !== 'string') return '';
  return text.trim().slice(0, 30);
}

function normalizeQuality(value) {
  const quality = Number.parseInt(value, 10);
  if (!Number.isFinite(quality)) return 80;
  return Math.min(95, Math.max(30, quality));
}

// SVG-плашка не должна быть больше картинки, иначе sharp бросит ошибку composite
function createWatermarkSvg(text, imageWidth, imageHeight) {
  const safeTextSource = normalizeWatermark(text);
  if (!safeTextSource) return null;

  const width = Math.min(imageWidth, 400);
  const height = Math.min(imageHeight, 48);
  if (width < 16 || height < 12) return null;

  const fontSize = Math.min(18, Math.floor(height * 0.45));
  const maxChars = Math.max(1, Math.floor((width - 24) / (fontSize * 0.6)));
  const displayText = safeTextSource.length > maxChars
    ? `${safeTextSource.slice(0, Math.max(1, maxChars - 1))}…`
    : safeTextSource;
  const safeText = escapeXml(displayText);

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="${width}" height="${height}" rx="6" fill="rgba(0,0,0,0.45)" />
  <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle"
        font-family="Arial, sans-serif" font-size="${fontSize}" fill="rgba(255,255,255,0.9)">
    ${safeText}
  </text>
</svg>`;

  return Buffer.from(svg, 'utf8');
}

async function processImage(buffer, options = {}) {
  const watermarkText = normalizeWatermark(options.watermarkText);
  const quality = normalizeQuality(options.quality);
  const id = crypto.randomUUID();

  // Проверяем, что sharp вообще может декодировать файл
  try {
    await sharp(buffer).rotate().metadata();
  } catch (err) {
    throw new MediaError('Файл повреждён или не является изображением');
  }

  await fs.mkdir(UPLOADS_DIR, { recursive: true });

  const thumbPath = path.join(UPLOADS_DIR, `${id}-thumb.webp`);
  const fullPath = path.join(UPLOADS_DIR, `${id}-full.webp`);

  try {
    // Версия 1: квадратное превью 300x300
    await sharp(buffer)
      .rotate()
      .resize(300, 300, { fit: 'cover' })
      .webp({ quality: 75 })
      .toFile(thumbPath);

    // Версия 2: основная, не шире 1200 px, без растягивания
    const base = sharp(buffer)
      .rotate()
      .resize({ width: 1200, withoutEnlargement: true });

    let result;

    if (watermarkText) {
      // Промежуточный PNG нужен, чтобы узнать точные габариты после resize
      const { data: png, info } = await base.png().toBuffer({ resolveWithObject: true });
      const watermark = createWatermarkSvg(watermarkText, info.width, info.height);

      let pipeline = sharp(png);
      if (watermark) {
        pipeline = pipeline.composite([{ input: watermark, gravity: 'southeast' }]);
      }

      result = await pipeline.webp({ quality }).toBuffer({ resolveWithObject: true });
    } else {
      result = await base.webp({ quality }).toBuffer({ resolveWithObject: true });
    }

    await fs.writeFile(fullPath, result.data);

    const sizeOriginal = buffer.length;
    const sizeProcessed = result.data.length;

    return {
      id,
      format: detectImageFormat(buffer),
      width: result.info.width,
      height: result.info.height,
      sizeOriginal,
      sizeProcessed,
      savedPercent: Math.round((1 - sizeProcessed / sizeOriginal) * 100),
      thumbUrl: `/uploads/${id}-thumb.webp`,
      fullUrl: `/uploads/${id}-full.webp`
    };
  } catch (err) {
    await fs.rm(thumbPath, { force: true });
    await fs.rm(fullPath, { force: true });
    if (err instanceof MediaError) throw err;
    throw new MediaError('Не удалось обработать изображение');
  }
}

module.exports = { processImage, MediaError };
