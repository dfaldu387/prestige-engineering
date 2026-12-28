import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { env } from '../../config/env.js';
import { errors } from '../../utils/errors.js';
import { randomToken } from '../../utils/crypto.js';

export const AVATAR_URL_PREFIX = '/uploads/avatars/';

/** Multer keeps the file in memory; size is capped before the body is buffered to disk. */
export const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_AVATAR_BYTES, files: 1, fields: 0 },
}).single('avatar');

type DetectedImage = { ext: 'png' | 'jpg' | 'webp' };

/**
 * Identifies the image format from its magic bytes. The client-supplied
 * Content-Type and file name are ignored, so a renamed script cannot pass.
 */
export function detectImageType(buf: Buffer): DetectedImage | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp' };
  }
  return null;
}

export async function storeAvatar(adminId: string, file: Express.Multer.File): Promise<string> {
  if (!file || !file.buffer?.length) throw errors.validation('Choose an image to upload');
  const detected = detectImageType(file.buffer);
  if (!detected) throw errors.unsupportedMedia('Only PNG, JPEG or WebP images are allowed');

  const dir = path.resolve(process.cwd(), env.UPLOAD_DIR, 'avatars');
  await mkdir(dir, { recursive: true });
  const fileName = `${adminId}-${randomToken(12)}.${detected.ext}`;
  await writeFile(path.join(dir, fileName), file.buffer, { mode: 0o644 });
  return `${AVATAR_URL_PREFIX}${fileName}`;
}

/** Deletes a previously stored avatar. Only paths we issued are touched. */
export async function removeAvatar(avatarUrl: string | null): Promise<void> {
  if (!avatarUrl?.startsWith(AVATAR_URL_PREFIX)) return;
  const fileName = path.basename(avatarUrl);
  if (!/^[A-Za-z0-9_-]+\.(png|jpg|webp)$/.test(fileName)) return;
  await unlink(path.resolve(process.cwd(), env.UPLOAD_DIR, 'avatars', fileName)).catch(() => undefined);
}
