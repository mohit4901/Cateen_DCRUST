import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';
import { Errors } from '../utils/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const uploadRootDir = path.resolve(__dirname, '../../', env.UPLOAD_DIR);

if (!fs.existsSync(uploadRootDir)) {
  fs.mkdirSync(uploadRootDir, { recursive: true });
}

const ALLOWED_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    cb(null, uploadRootDir);
  },
  filename(_req, file, cb) {
    const ext = ALLOWED_MIME.get(file.mimetype) || '.jpg';
    const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, name);
  },
});

export const imageUpload = multer({
  storage,
  limits: {
    fileSize: env.MAX_UPLOAD_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(
        Errors.badRequest('Only JPEG, PNG, and WebP images are allowed', 'INVALID_FILE_TYPE')
      );
    }
    return cb(null, true);
  },
});

/**
 * Inspect actual file magic bytes after upload so a spoofed Content-Type header
 * cannot smuggle arbitrary HTML/JS/executables into /uploads.
 */
export function verifyImageMagicBytes(req, _res, next) {
  if (!req.file) return next();
  const filePath = req.file.path;
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    fd = null;

    const isJpeg = bytesRead >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng =
      bytesRead >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a;
    const isWebp =
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP';

    if (!isJpeg && !isPng && !isWebp) {
      fs.unlinkSync(filePath);
      return next(
        Errors.badRequest(
          'Uploaded file content is not a valid JPEG, PNG, or WebP image',
          'INVALID_FILE_CONTENT'
        )
      );
    }
    return next();
  } catch (err) {
    if (fd !== null && fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
    return next(err);
  }
}
