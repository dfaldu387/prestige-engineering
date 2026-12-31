import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router, type Response } from 'express';
import { eq } from 'drizzle-orm';
import multer from 'multer';
import { z } from 'zod';
import { INSPECTION_KINDS, type PermissionKey } from '@abvigor/shared';
import { env } from '../../config/env.js';
import { db } from '../../database/db.js';
import { files } from '../../database/schema.js';
import { authenticate } from '../../middleware/authenticate.js';
import { actorHas } from '../../middleware/authorize.js';
import { parse } from '../../middleware/validate.js';
import { asyncRoute } from '../../utils/async.js';
import { errors } from '../../utils/errors.js';
import { uuidParam } from '../../utils/query.js';
import { sendOk } from '../../utils/response.js';
import { detectImageType } from '../profile/avatar.js';

export const filesRouter = Router();
filesRouter.use(asyncRoute(authenticate));

const FILE_DIR = path.resolve(process.cwd(), env.UPLOAD_DIR, 'files');
const TEMPLATE_DIR = fileURLToPath(new URL('../../../templates', import.meta.url));
/** Modules that attach documents. A file opens only for people who may view that module. */
const moduleSchema = z.object({ module: z.enum(['orders', 'purchases', 'jobwork', 'masters', 'dispatch']) });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_FILE_BYTES, files: 1, fields: 0 },
}).single('file');

/** Type by content, never by the name or type the browser claims. */
function detect(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  const image = detectImageType(buf);
  return image && { ext: image.ext, mime: image.ext === 'jpg' ? 'image/jpeg' : `image/${image.ext}` };
}

/**
 * @openapi
 * /files:
 *   post:
 *     tags: [Files]
 *     summary: Upload a PDF or image for an order, jobwork challan, part drawing or sales invoice
 *     parameters:
 *       - { name: module, in: query, required: true, schema: { type: string, enum: [orders, purchases, jobwork, masters, dispatch] } }
 *     responses:
 *       201: { description: Id and name to store on the record }
 * /files/{id}:
 *   get:
 *     tags: [Files]
 *     summary: Open an uploaded file. Needs the view right of its module.
 *     parameters:
 *       - { name: id, in: path, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: The file }
 */
filesRouter.post(
  '/',
  (req, _res, next) => {
    const { module } = parse(moduleSchema, req.query);
    if (!actorHas(req, `${module}.edit`)) throw errors.forbidden(`Missing permission: ${module}.edit`);
    next();
  },
  upload,
  asyncRoute(async (req, res) => {
    const { module } = parse(moduleSchema, req.query);
    if (!req.file?.buffer.length) throw errors.validation('Choose a file to upload');
    const type = detect(req.file.buffer);
    if (!type) throw errors.unsupportedMedia('Only PDF, PNG, JPEG or WebP files are allowed');
    const storedName = `${randomUUID()}.${type.ext}`;
    // Browsers send the file name as UTF-8 bytes, which multer reads as Latin-1.
    const name = path.basename(Buffer.from(req.file.originalname, 'latin1').toString('utf8')).slice(0, 200);
    await mkdir(FILE_DIR, { recursive: true });
    await writeFile(path.join(FILE_DIR, storedName), req.file.buffer, { mode: 0o640 });
    try {
      const [row] = await db
        .insert(files)
        .values({ name, mime: type.mime, size: req.file.size, storedName, module, uploadedBy: req.auth!.adminId })
        .returning();
      sendOk(res, { id: row!.id, name: row!.name }, 201);
    } catch (err) {
      await unlink(path.join(FILE_DIR, storedName)).catch(() => undefined);
      throw err;
    }
  }),
);

/** The company's Excel report formats. The attendance workbook lists employees, so it needs the people right. */
filesRouter.get(
  '/templates/:name',
  asyncRoute(async (req, res) => {
    const name = parse(z.enum([...INSPECTION_KINDS, 'jobwork', 'attendance', 'production']), req.params.name);
    const right: PermissionKey =
      name === 'attendance'
        ? 'people.view'
        : name === 'jobwork' || name === 'production'
          ? `${name}.view`
          : 'quality.view';
    if (!actorHas(req, right)) throw errors.forbidden(`Missing permission: ${right}`);
    await send(res, TEMPLATE_DIR, `${name === 'finalqc' ? 'final' : name}-template.xlsx`);
  }),
);

filesRouter.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const [row] = await db
      .select()
      .from(files)
      .where(eq(files.id, uuidParam(req)));
    if (!row) throw errors.notFound('File');
    // Inspectors measure against the drawing, so part drawings also open for the quality department.
    const drawing = row.module === 'masters' && actorHas(req, 'quality.view');
    if (!drawing && !actorHas(req, `${row.module}.view`))
      throw errors.forbidden(`Missing permission: ${row.module}.view`);
    res.setHeader('Content-Type', row.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(row.name)}`);
    await send(res, FILE_DIR, row.storedName);
  }),
);

function send(res: Response, root: string, name: string): Promise<void> {
  return new Promise((resolve, reject) =>
    res.sendFile(name, { root, dotfiles: 'deny' }, (err) =>
      err ? reject((err as { status?: number }).status === 404 ? errors.notFound('File') : err) : resolve(),
    ),
  );
}
