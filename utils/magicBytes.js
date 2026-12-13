'use strict';

/**
 * Определение реального формата изображения по сигнатуре первых байтов.
 * Расширение файла и заголовок Content-Type полностью игнорируются.
 */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MIN_SIGNATURE_LENGTH = 12;

function isJpeg(buffer) {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

function isPng(buffer) {
  return buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE);
}

function isWebp(buffer) {
  if (buffer.length < MIN_SIGNATURE_LENGTH) return false;
  // RIFF....WEBP — одного RIFF недостаточно (.wav и .avi используют тот же контейнер)
  return buffer.subarray(0, 4).toString('ascii') === 'RIFF'
    && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
}

/**
 * @param {Buffer|Uint8Array|null|undefined} buffer
 * @returns {'jpeg'|'png'|'webp'|null} реальный формат или null
 */
function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  // Слишком короткий буфер не может быть ни одним из поддерживаемых форматов
  if (buffer.length < MIN_SIGNATURE_LENGTH) return null;

  if (isJpeg(buffer)) return 'jpeg';
  if (isPng(buffer)) return 'png';
  if (isWebp(buffer)) return 'webp';

  return null;
}

module.exports = { detectImageFormat, isJpeg, isPng, isWebp, MIN_SIGNATURE_LENGTH };
