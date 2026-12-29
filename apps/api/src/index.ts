// Env must load + validate before anything else (fails fast on bad config).
import { env } from "./env";
import type { Server } from "http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
// import dotenv from "dotenv"; // [hardening] moved to ./env (loaded first)
import { Prisma, PrismaClient } from "@prisma/client";
// import { z } from "zod"; // [hardening] schemas moved to ./lib/validation
import { z } from "zod"; // used for small route-level schemas (parentSlug) and typing
// import crypto from "crypto"; // [hardening] token helpers live in ./lib/tokens
import multer from "multer";
import { Client as MinioClient } from "minio";
import rateLimit from "express-rate-limit";
// import { sniffImageType, type SniffedImage } from "./lib/fileType"; // [wp1] + stripJpegMetadata
import {
  sniffImageType,
  stripJpegMetadata,
  type SniffedImage,
} from "./lib/fileType";
import { HttpError } from "./lib/httpError";
import {
  makeSlug,
  makeEditToken,
  extractBearerToken,
  hashToken,
  hexDigestsEqual,
} from "./lib/tokens";
// [wp1] content schema is now built from an extendable object + rules
// import {
//   buildCardContentSchema,
//   isAllowedPhotoUrl,
//   type CardContentInput,
// } from "./lib/validation";
import {
  buildCardContentObject,
  withCardContentRules,
  isAllowedPhotoUrl,
  stickerSrcFor,
  type CardContentInput,
  type ThemeId,
} from "./lib/validation";
import {
  LINK_PREVIEW_CSP,
  renderCardPreviewHtml,
  renderNotFoundHtml,
} from "./lib/linkPreview";

// dotenv.config(); // [hardening] now done in ./env before any client is created

const app = express();
const prisma = new PrismaClient();

// ============================================
// SECURITY MIDDLEWARE: proxy trust, headers, CORS
// ============================================

// Only trust X-Forwarded-* when explicitly configured (TRUST_PROXY). With the
// default (false) req.ip is the socket address, so rate limits can't be
// bypassed by spoofing X-Forwarded-For.
app.set("trust proxy", env.trustProxy);

// app.use(helmet()); // [hardening] Referrer-Policy now set explicitly below
app.use(
  helmet({
    // Never leak card URLs (slug, #t= manage fragments are not sent anyway) via Referer.
    referrerPolicy: { policy: "no-referrer" },
  }),
);

// CORS configuration
// app.use(cors()); // [hardening] was open to every origin; now allowlisted via WEB_ORIGIN
const allowedOrigins = new Set<string>(env.webOrigins);
app.use(
  cors({
    origin: (origin, cb) => {
      // Non-browser clients (curl, server-to-server) send no Origin header.
      if (!origin || allowedOrigins.has(origin)) return cb(null, true);
      return cb(null, false); // no CORS headers -> browser blocks the response
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  }),
);

// JSON payload limit - 2MB max for request bodies
app.use(express.json({ limit: "2mb" }));

// URL-encoded payload limit
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

// ============================================
// RATE LIMITING - Abuse Prevention
// ============================================
// Budgets are per IP per 15 minutes. A realistic card is ~5 photo uploads +
// 1 create + 1 share-image upload, with some retries/re-tries of the editor.

// General API rate limit: 100 requests per 15 minutes per IP
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: { error: "Too many requests, please try again later." },
  standardHeaders: true, // Return rate limit info in headers
  legacyHeaders: false,
});

// [hardening] 10 uploads/15min was too tight for one card (5 photos + share image + retries)
// // Strict rate limit for uploads: 10 uploads per 15 minutes per IP
// const uploadLimiter = rateLimit({
//   windowMs: 15 * 60 * 1000, // 15 minutes
//   max: 10, // limit each IP to 10 uploads per windowMs
//   message: { error: "Too many uploads, please try again later." },
//   standardHeaders: true,
//   legacyHeaders: false,
// });

// Upload rate limit: 30 uploads per 15 minutes per IP
// (≈ several full cards of 5 photos + 1 share image, incl. retries).
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  message: { error: "Too many uploads, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

// [hardening] raised from 5 to 10 per 15 minutes
// // Card creation rate limit: 5 cards per 15 minutes per IP
// const createCardLimiter = rateLimit({
//   windowMs: 15 * 60 * 1000, // 15 minutes
//   max: 5, // limit each IP to 5 card creations per windowMs
//   message: { error: "Too many cards created, please try again later." },
//   standardHeaders: true,
//   legacyHeaders: false,
// });

// Card creation rate limit: 10 cards per 15 minutes per IP
const createCardLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: { error: "Too many cards created, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply general rate limiter to all routes
app.use(generalLimiter);

// ============================================
// FILE UPLOAD CONFIGURATION - Size & Type Limits
// ============================================

// File size limits and validation
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB max file size
const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
];

// Multer configuration with strict limits.
// fileFilter is only a cheap early reject based on client-supplied metadata;
// the authoritative check is the magic-byte sniff in the route handlers.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE, // 10MB max
    files: 1, // Only 1 file per request
    fields: 10, // Max 10 fields in multipart form
    fieldSize: 1024 * 1024, // 1MB max per field
  },
  fileFilter: (req, file, cb) => {
    // Validate MIME type
    if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
      return cb(
        // [hardening] errors now carry a statusCode so the global handler returns 400
        // new Error(
        //   `Invalid file type. Allowed: ${ALLOWED_IMAGE_TYPES.join(", ")}`,
        // ),
        new HttpError(
          400,
          `Invalid file type. Allowed: ${ALLOWED_IMAGE_TYPES.join(", ")}`,
        ),
      );
    }

    // Validate file extension
    const ext = file.originalname.split(".").pop()?.toLowerCase();
    const allowedExts = ["jpg", "jpeg", "png", "webp", "gif"];
    if (!ext || !allowedExts.includes(ext)) {
      // return cb(new Error("Invalid file extension")); // [hardening] see above
      return cb(new HttpError(400, "Invalid file extension"));
    }

    cb(null, true);
  },
});

const minio = new MinioClient({
  endPoint: env.minio.endPoint,
  port: env.minio.port,
  useSSL: env.minio.useSSL,
  accessKey: env.minio.accessKey,
  secretKey: env.minio.secretKey,
});

const BUCKET = env.minio.bucket;
const PUBLIC_BASE = env.minio.publicBase;

// [hardening] env validation moved to ./env (runs before clients are created)
// // Validate required environment variables
// const requiredEnvVars = [
//   "DATABASE_URL",
//   "MINIO_ACCESS_KEY",
//   "MINIO_SECRET_KEY",
//   "MINIO_BUCKET",
//   "MINIO_PUBLIC_BASE_URL",
// ];
//
// const missingEnvVars = requiredEnvVars.filter(
//   (varName) => !process.env[varName],
// );
// if (missingEnvVars.length > 0) {
//   console.error("❌ Missing required environment variables:");
//   missingEnvVars.forEach((varName) => console.error(`   - ${varName}`));
//   console.error("\nPlease create a .env file based on .env.example");
//   process.exit(1);
// }

// ============================================
// UPLOAD ENDPOINTS - With Rate Limiting & Validation
// ============================================

// Helper function to validate file size (additional check beyond multer)
function validateFileSize(file: Express.Multer.File): boolean {
  return file.size > 0 && file.size <= MAX_FILE_SIZE;
}

function randomObjectName(prefix: string, ext: string): string {
  return `${prefix}/${Date.now()}-${Math.random().toString(16).slice(2)}.${ext}`;
}

/** Validates the uploaded file and returns its sniffed type, or throws HttpError. */
function requireImage(
  file: Express.Multer.File | undefined,
  allowed?: SniffedImage["mime"][],
  maxBytes: number = MAX_FILE_SIZE, // [wp1] per-route cap (backgrounds: 3MB)
): SniffedImage {
  if (!file) throw new HttpError(400, "No file uploaded");
  // if (!validateFileSize(file)) { // [wp1] honours the per-route cap
  if (!validateFileSize(file) || file.size > maxBytes) {
    throw new HttpError(
      400,
      // `File too large. Maximum size: ${MAX_FILE_SIZE / 1024 / 1024}MB`,
      `File too large. Maximum size: ${maxBytes / 1024 / 1024}MB`,
    );
  }
  const sniffed = sniffImageType(file.buffer);
  if (!sniffed || (allowed && !allowed.includes(sniffed.mime))) {
    throw new HttpError(400, "Invalid image file");
  }
  return sniffed;
}

// [hardening] replaced: extension/Content-Type came from client filename/MIME,
// and the catch-block string matching was dead code (multer errors never reach it).
// app.post("/upload", uploadLimiter, upload.single("file"), async (req, res) => {
//   try {
//     if (!req.file) {
//       return res.status(400).json({ error: "No file uploaded" });
//     }
//
//     // Additional file size validation
//     if (!validateFileSize(req.file)) {
//       return res.status(400).json({
//         error: `File too large. Maximum size: ${MAX_FILE_SIZE / 1024 / 1024}MB`,
//       });
//     }
//
//     // MIME type already validated by multer fileFilter
//     const ext = req.file.originalname.split(".").pop() || "jpg";
//     const objectName = `photos/${Date.now()}-${Math.random()
//       .toString(16)
//       .slice(2)}.${ext}`;
//
//     await minio.putObject(BUCKET, objectName, req.file.buffer, req.file.size, {
//       "Content-Type": req.file.mimetype,
//     });
//
//     const url = `${PUBLIC_BASE}/${BUCKET}/${objectName}`;
//     res.json({ url });
//   } catch (e: any) {
//     // Handle multer errors
//     if (e.message?.includes("File too large")) {
//       return res.status(413).json({
//         error: `File too large. Maximum size: ${MAX_FILE_SIZE / 1024 / 1024}MB`,
//       });
//     }
//     if (e.message?.includes("Invalid file")) {
//       return res.status(400).json({ error: e.message });
//     }
//     res.status(500).json({ error: e?.message ?? "Upload failed" });
//   }
// });

app.post(
  "/upload",
  uploadLimiter,
  upload.single("file"),
  async (req, res, next) => {
    try {
      const file = req.file;
      const type = requireImage(file);
      const objectName = randomObjectName("photos", type.ext);
      // [wp1] JPEG photos are stored without Exif/XMP/IPTC (GPS etc.).
      const body = withoutJpegMetadata(file!.buffer, type);

      // await minio.putObject(BUCKET, objectName, file!.buffer, file!.size, {
      await minio.putObject(BUCKET, objectName, body, body.length, {
        "Content-Type": type.mime,
      });

      const url = `${PUBLIC_BASE}/${BUCKET}/${objectName}`;
      res.json({ url });
    } catch (e) {
      next(e);
    }
  },
);

// ============================================
// [wp1] BACKGROUND UPLOADS (custom template)
// ============================================

const MAX_BACKGROUND_SIZE = 3 * 1024 * 1024; // 3MB
const BACKGROUND_TYPES: SniffedImage["mime"][] = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

// Separate multer instance: smaller cap, no GIF. As above, fileFilter is only
// a cheap early reject; the magic-byte sniff is authoritative.
const backgroundUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_BACKGROUND_SIZE,
    files: 1,
    fields: 10,
    fieldSize: 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const okMime = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    const ext = file.originalname.split(".").pop()?.toLowerCase();
    if (!okMime.includes(file.mimetype) || !ext || !["jpg", "jpeg", "png", "webp"].includes(ext)) {
      return cb(new HttpError(400, "Invalid file type. Allowed: JPEG, PNG, WebP"));
    }
    cb(null, true);
  },
});

/** Runs multer and turns its size error into a 413 naming this route's cap. */
function singleFileWithCap(
  mw: ReturnType<typeof multer>,
  maxBytes: number,
): express.RequestHandler {
  const handler = mw.single("file");
  return (req, res, next) => {
    handler(req, res, (err?: unknown) => {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        return next(
          new HttpError(413, `File too large. Maximum size: ${maxBytes / 1024 / 1024}MB`),
        );
      }
      next(err as Error | undefined);
    });
  };
}

/** JPEGs lose APP1/APP13 metadata (Orientation kept); other types unchanged. */
function withoutJpegMetadata(buf: Buffer, type: SniffedImage): Buffer {
  if (type.mime !== "image/jpeg") return buf;
  const stripped = stripJpegMetadata(buf);
  if (!stripped) throw new HttpError(400, "Invalid image file");
  return stripped;
}

/**
 * Moderation hook for user-uploaded images. Currently a no-op.
 * This is the place to call an image-moderation API (e.g. a cloud vision
 * "safe search" endpoint) and, on a hit, delete the object and throw
 * HttpError(422). It runs after the object is stored so the moderation
 * service can fetch it by URL if it needs to.
 */
async function moderateImage(_objectName: string): Promise<void> {
  // intentionally empty
}

app.post(
  "/upload-background",
  uploadLimiter, // shares the 30/15min upload budget (same limiter instance)
  singleFileWithCap(backgroundUpload, MAX_BACKGROUND_SIZE),
  async (req, res, next) => {
    try {
      const file = req.file;
      const type = requireImage(file, BACKGROUND_TYPES, MAX_BACKGROUND_SIZE);
      const body = withoutJpegMetadata(file!.buffer, type);
      // Re-sniff after stripping (defence in depth).
      if (sniffImageType(body)?.mime !== type.mime) {
        throw new HttpError(400, "Invalid image file");
      }
      const objectName = randomObjectName("backgrounds", type.ext);

      await minio.putObject(BUCKET, objectName, body, body.length, {
        "Content-Type": type.mime,
      });
      await moderateImage(objectName);

      const url = `${PUBLIC_BASE}/${BUCKET}/${objectName}`;
      res.json({ url });
    } catch (e) {
      next(e);
    }
  },
);

// [hardening] replaced: auth was skipped when no token was sent (fail-open)
// app.post(
//   "/upload-card-image",
//   uploadLimiter,
//   upload.single("file"),
//   async (req, res) => {
//     try {
//       if (!req.file) {
//         return res.status(400).json({ error: "No file uploaded" });
//       }
//
//       // Additional file size validation
//       if (!validateFileSize(req.file)) {
//         return res.status(400).json({
//           error: `File too large. Maximum size: ${MAX_FILE_SIZE / 1024 / 1024}MB`,
//         });
//       }
//
//       // Optional editToken validation for MVP-safe approach
//       // If token provided, validate it exists in DB (basic ownership check)
//       const editToken =
//         req.body.editToken || req.headers.authorization?.replace("Bearer ", "");
//       if (editToken) {
//         const card = await prisma.card.findUnique({ where: { editToken } });
//         if (!card) {
//           return res
//             .status(401)
//             .json({ error: "Invalid or missing edit token" });
//         }
//         // Token valid - proceed with upload
//       }
//
//       const objectName = `cards/${Date.now()}-${Math.random()
//         .toString(16)
//         .slice(2)}.png`;
//
//       await minio.putObject(
//         BUCKET,
//         objectName,
//         req.file.buffer,
//         req.file.size,
//         {
//           "Content-Type": "image/png",
//         },
//       );
//
//       const url = `${PUBLIC_BASE}/${BUCKET}/${objectName}`;
//       res.json({ url });
//     } catch (e: any) {
//       // Handle multer errors
//       if (e.message?.includes("File too large")) {
//         return res.status(413).json({
//           error: `File too large. Maximum size: ${MAX_FILE_SIZE / 1024 / 1024}MB`,
//         });
//       }
//       if (e.message?.includes("Invalid file")) {
//         return res.status(400).json({ error: e.message });
//       }
//       res.status(500).json({ error: e?.message ?? "Upload failed" });
//     }
//   },
// );

/**
 * Resolves the card owning the presented `Authorization: Bearer <token>`.
 * Only the SHA-256 hash is looked up (legacy plaintext tokens were backfilled
 * into editTokenHash by migration 20261220120000). Returns null when the
 * header is missing/malformed or the token matches no card.
 */
async function authenticateCard(req: express.Request) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return null;
  const hash = hashToken(token);
  const card = await prisma.card.findUnique({
    where: { editTokenHash: hash },
    select: { id: true, slug: true, status: true, editTokenHash: true },
  });
  // Defence in depth: constant-time re-check of the digest after lookup.
  if (!card?.editTokenHash || !hexDigestsEqual(card.editTokenHash, hash)) {
    return null;
  }
  return card;
}

// [hardening] replaced: plaintext editToken lookup -> authenticateCard (hash lookup)
// /**
//  * Rejects (401) unless `Authorization: Bearer <editToken>` belongs to a card.
//  * Runs BEFORE multer so unauthenticated requests never get their body buffered.
//  */
// async function requireCardToken(
//   req: express.Request,
//   _res: express.Response,
//   next: express.NextFunction,
// ) {
//   try {
//     const token = extractBearerToken(req.headers.authorization);
//     if (!token) throw new HttpError(401, "Missing or invalid edit token");
//     const card = await prisma.card.findUnique({
//       where: { editToken: token },
//       select: { id: true },
//     });
//     if (!card) throw new HttpError(401, "Missing or invalid edit token");
//     next();
//   } catch (e) {
//     next(e);
//   }
// }

/**
 * Rejects (401) unless the Bearer token belongs to a live (non-deleted,
 * non-blocked) card. Runs BEFORE multer so unauthenticated requests never get
 * their body buffered.
 */
async function requireCardToken(
  req: express.Request,
  _res: express.Response,
  next: express.NextFunction,
) {
  try {
    const card = await authenticateCard(req);
    if (!card || card.status === "DELETED" || card.status === "BLOCKED") {
      throw new HttpError(401, "Missing or invalid edit token");
    }
    next();
  } catch (e) {
    next(e);
  }
}

app.post(
  "/upload-card-image",
  uploadLimiter,
  requireCardToken,
  upload.single("file"),
  async (req, res, next) => {
    try {
      const file = req.file;
      requireImage(file, ["image/png"]);
      const objectName = randomObjectName("cards", "png");

      await minio.putObject(BUCKET, objectName, file!.buffer, file!.size, {
        "Content-Type": "image/png",
      });

      const url = `${PUBLIC_BASE}/${BUCKET}/${objectName}`;
      res.json({ url });
    } catch (e) {
      next(e);
    }
  },
);

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// ============================================
// CARD VALIDATION & WRITE HELPERS
// ============================================

// [hardening] replaced by z.enum(...) in ./lib/validation (invalid values now rejected with 400)
// const allowedShapes = new Set(["circle", "heart", "triangle", "square"]);
// const allowedFits = new Set(["cover", "contain"]);
//
// const PhotoInputSchema = z.object({
//   frameIndex: z.number().int().min(0),
//   url: z.string().min(1),
//   x: z.number().optional(),
//   y: z.number().optional(),
//   scale: z.number().optional(),
//   rotate: z.number().optional(),
//   shape: z.string().optional(),
//   fit: z.string().optional(),
// });
// const StickerInputSchema = z.object({
//   stickerId: z.string().min(1).max(64),
//   src: z.string().min(1).max(255),
//   x: z.number().optional(),
//   y: z.number().optional(),
//   scale: z.number().optional(),
//   rotate: z.number().optional(),
//   z: z.number().int().optional(),
// });
// const TextLayerInputSchema = z.object({
//   content: z.string().min(1).max(200),
//   color: z.string().min(1).max(32),
//   style: z.enum(["handwritten", "cursive", "modern", "classic", "elegant"]),
//   x: z.number().optional(),
//   y: z.number().optional(),
//   scale: z.number().optional(),
//   rotate: z.number().optional(),
//   z: z.number().int().optional(),
// });
//
// const CreateCardSchema = z.object({
//   templateId: z.string().min(1).max(50),
//   message: z.string().max(120).default(""),
//   textColor: z.string().min(1).max(32).optional(),
//   textStyle: z
//     .enum(["handwritten", "cursive", "modern", "classic", "elegant"])
//     .optional(),
//   photoUrl: z.string().min(1).optional(),
//   photoX: z.number().optional(),
//   photoY: z.number().optional(),
//   photoScale: z.number().optional(),
//   photoRotate: z.number().optional(),
//   shape: z.string().optional(),
//   revealType: z
//     .enum(["findHeart", "bringTogether", "scratchCard", "breakHeart"])
//     .optional(),
//   photos: z.array(PhotoInputSchema).max(10).optional(), // Max 10 photos
//   stickers: z.array(StickerInputSchema).max(20).optional(), // Max 20 stickers
//   textLayers: z.array(TextLayerInputSchema).max(10).optional(), // Max 10 text layers
// });

// [wp1] replaced: object + cross-field rules (custom template <-> bgUrl)
// const CardContentSchema = buildCardContentSchema((url) =>
//   isAllowedPhotoUrl(url, PUBLIC_BASE, BUCKET),
// );
const CardContentObject = buildCardContentObject(
  (url) => isAllowedPhotoUrl(url, PUBLIC_BASE, BUCKET, "photos"),
  (url) => isAllowedPhotoUrl(url, PUBLIC_BASE, BUCKET, "backgrounds"),
);
const CardContentSchema = withCardContentRules(CardContentObject);
// const CreateCardSchema = CardContentSchema; // [hardening] now also accepts parentSlug
const SlugSchema = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
// const CreateCardSchema = CardContentSchema.extend({ // [wp1] extend the object, then add rules
const CreateCardSchema = withCardContentRules(
  CardContentObject.extend({
    // Optional: the card this one replies to. Ignored unless it is public.
    parentSlug: SlugSchema.optional(),
  }),
);

/** Parses a request body or throws 400 with the flattened zod errors. */
function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, "Validation error", z.flattenError(parsed.error));
  }
  return parsed.data;
}

// [hardening] slug/token helpers moved to ./lib/tokens (slug is now 16 bytes)
// function makeSlug() {
//   return crypto.randomBytes(6).toString("base64url");
// }
//
// function makeEditToken() {
//   return crypto.randomBytes(64).toString("hex"); // 128 char hex string
// }
// [hardening] replaced by makeEditToken() in ./lib/tokens (32 bytes; only the hash is stored)
// function makeEditToken() {
//   // Unchanged format (hashing is introduced separately).
//   return crypto.randomBytes(64).toString("hex"); // 128 char hex string
// }

/** Maps validated input to Prisma scalar fields + child rows (shared by create/update). */
function toCardWriteData(data: CardContentInput) {
  const photos = (data.photos ?? [])
    .slice()
    .sort((a, b) => a.frameIndex - b.frameIndex);

  // normalize legacy defaults from first photo if multi present
  const first = photos[0] ?? null;

  // [wp1] Background fields only make sense with a bg (templateId "custom");
  // the schema guarantees bgUrl <-> custom, so reset transforms otherwise.
  const bgUrl = data.bgUrl ?? null;

  const scalars = {
    templateId: data.templateId,
    bgUrl,
    bgX: bgUrl ? (data.bgX ?? 0) : 0,
    bgY: bgUrl ? (data.bgY ?? 0) : 0,
    bgScale: bgUrl ? (data.bgScale ?? 1) : 1,
    // Stored verbatim: React escapes text on output. (The old sanitizer
    // stripped quotes/apostrophes, which was lossy and not a real XSS defence.)
    message: data.message ?? "",
    textColor: data.textColor ?? "#FFFFFF",
    textStyle: data.textStyle ?? "modern",
    revealType: data.revealType ?? null,

    // legacy single-photo columns
    photoUrl: first?.url ?? data.photoUrl ?? "",
    photoX: first?.x ?? data.photoX ?? 0,
    photoY: first?.y ?? data.photoY ?? 0,
    photoScale: first?.scale ?? data.photoScale ?? 1,
    photoRotate: first?.rotate ?? data.photoRotate ?? 0,
    shape: first?.shape ?? data.shape ?? "heart",
  };

  const photoRows: Prisma.CardPhotoCreateWithoutCardInput[] = photos.map(
    (p) => ({
      frameIndex: p.frameIndex,
      url: p.url,
      x: p.x ?? 0,
      y: p.y ?? 0,
      scale: p.scale ?? 1,
      rotate: p.rotate ?? 0,
      shape: p.shape ?? "heart",
      fit: p.fit ?? "cover",
    }),
  );

  const stickerRows: Prisma.CardStickerCreateWithoutCardInput[] = (
    data.stickers ?? []
  ).map((s, idx) => ({
    stickerId: s.stickerId,
    // src: s.src, // [wp1] derived from stickerId (validated by the schema)
    src: stickerSrcFor(s.stickerId)!,
    x: s.x ?? 0,
    y: s.y ?? 0,
    scale: s.scale ?? 1,
    rotate: s.rotate ?? 0,
    z: s.z ?? idx,
  }));

  const textLayerRows: Prisma.CardTextLayerCreateWithoutCardInput[] = (
    data.textLayers ?? []
  ).map((t, idx) => ({
    content: t.content,
    color: t.color,
    style: t.style,
    x: t.x ?? 0,
    y: t.y ?? 0,
    scale: t.scale ?? 1,
    rotate: t.rotate ?? 0,
    z: t.z ?? idx,
  }));

  // [wp1] undefined = "not sent": create fills a default, update keeps the stored theme.
  const themeId: ThemeId | undefined = data.themeId;

  // return { scalars, photoRows, stickerRows, textLayerRows }; // [wp1] + themeId
  return { scalars, themeId, photoRows, stickerRows, textLayerRows };
}

function isUniqueViolationOn(e: unknown, field: string): boolean {
  if (
    !(e instanceof Prisma.PrismaClientKnownRequestError) ||
    e.code !== "P2002"
  ) {
    return false;
  }
  const target = (e.meta as { target?: unknown } | undefined)?.target;
  if (Array.isArray(target)) return target.includes(field);
  return typeof target === "string" && target.includes(field);
}

const MAX_SLUG_ATTEMPTS = 5;

// Fields returned to the public (receiver) view. Excludes editToken and the
// card's internal id / child cardId. Child `id`s are kept because the web UI
// uses them as React keys and SVG clipPath ids.
const publicCardSelect = {
  slug: true,
  templateId: true,
  photoUrl: true,
  message: true,
  textColor: true,
  textStyle: true,
  photoX: true,
  photoY: true,
  photoScale: true,
  photoRotate: true,
  revealType: true,
  createdAt: true,
  shape: true,
  // [wp1] theme + custom background (public: needed to render the card)
  themeId: true,
  bgUrl: true,
  bgX: true,
  bgY: true,
  bgScale: true,
  photos: {
    select: {
      id: true,
      frameIndex: true,
      url: true,
      x: true,
      y: true,
      scale: true,
      rotate: true,
      shape: true,
      fit: true,
    },
    orderBy: { frameIndex: "asc" },
  },
  stickers: {
    select: {
      id: true,
      stickerId: true,
      src: true,
      x: true,
      y: true,
      scale: true,
      rotate: true,
      z: true,
    },
  },
  textLayers: {
    select: {
      id: true,
      content: true,
      color: true,
      style: true,
      x: true,
      y: true,
      scale: true,
      rotate: true,
      z: true,
    },
  },
} satisfies Prisma.CardSelect;

// ============================================
// CARD ENDPOINTS
// ============================================

// [hardening] replaced: racy check-then-insert slug loop, lossy message
// sanitizer, no try/catch (unhandled rejections in Express 5 still reach the
// handler, but errors are now explicit), and inline mapping moved to toCardWriteData.
// app.post("/cards", createCardLimiter, async (req, res) => {
//   const parsed = CreateCardSchema.safeParse(req.body);
//   if (!parsed.success) {
//     return res.status(400).json({ error: parsed.error.flatten() });
//   }
//
//   const data = parsed.data;
//
//   // Sanitize text inputs to prevent XSS
//   const sanitizedMessage = (data.message ?? "").replace(/[<>"']/g, "");
//
//   const incomingPhotos = (data.photos ?? [])
//     .slice()
//     .sort((a, b) => a.frameIndex - b.frameIndex);
//   const incomingStickers = (data.stickers ?? [])
//     .slice()
//     .map((s, idx) => ({ ...s, z: s.z ?? idx }));
//   const incomingTextLayers = (data.textLayers ?? [])
//     .slice()
//     .map((t, idx) => ({ ...t, z: t.z ?? idx }));
//
//   // photos are optional
//   const hasMulti = incomingPhotos.length > 0;
//   const hasLegacy = !!data.photoUrl;
//
//   // ensure unique slug and editToken
//   let slug = makeSlug();
//   let editToken = makeEditToken();
//   for (let i = 0; i < 5; i++) {
//     const exists = await prisma.card.findUnique({ where: { slug } });
//     if (!exists) break;
//     slug = makeSlug();
//     editToken = makeEditToken();
//   }
//
//   // normalize legacy defaults from first photo if multi present
//   const first = hasMulti ? incomingPhotos[0] : null;
//
//   const legacyShapeRaw = (first?.shape ?? data.shape ?? "heart") as string;
//   const legacyShape = allowedShapes.has(legacyShapeRaw)
//     ? legacyShapeRaw
//     : "heart";
//
//   const legacyRotate = first?.rotate ?? data.photoRotate ?? 0;
//
//   const legacyPhotoUrl = first?.url ?? data.photoUrl ?? "";
//   const legacyX = first?.x ?? data.photoX ?? 0;
//   const legacyY = first?.y ?? data.photoY ?? 0;
//   const legacyScale = first?.scale ?? data.photoScale ?? 1;
//
//   const createData: Parameters<typeof prisma.card.create>[0]["data"] = {
//     slug,
//     editToken,
//     templateId: data.templateId,
//     message: sanitizedMessage,
//     textColor: data.textColor ?? "#FFFFFF",
//     textStyle: data.textStyle ?? "modern",
//     revealType: data.revealType ?? null,
//
//     // legacy
//     photoUrl: legacyPhotoUrl,
//     photoX: legacyX,
//     photoY: legacyY,
//     photoScale: legacyScale,
//     photoRotate: legacyRotate,
//     shape: legacyShape,
//   };
//
//   if (hasMulti) {
//     createData.photos = {
//       create: incomingPhotos.map((p) => {
//         const shapeRaw = p.shape ?? "heart";
//         const shape = allowedShapes.has(shapeRaw) ? shapeRaw : "heart";
//
//         const fitRaw = p.fit ?? "cover";
//         const fit = allowedFits.has(fitRaw) ? fitRaw : "cover";
//
//         return {
//           frameIndex: p.frameIndex,
//           url: p.url,
//           x: p.x ?? 0,
//           y: p.y ?? 0,
//           scale: p.scale ?? 1,
//           rotate: p.rotate ?? 0,
//           shape,
//           fit,
//         };
//       }),
//     };
//   }
//
//   if (incomingStickers.length > 0) {
//     (createData as any).stickers = {
//       create: incomingStickers.map((s) => ({
//         stickerId: s.stickerId,
//         src: s.src,
//         x: s.x ?? 0,
//         y: s.y ?? 0,
//         scale: s.scale ?? 1,
//         rotate: s.rotate ?? 0,
//         z: s.z ?? 0,
//       })),
//     };
//   }
//
//   if (incomingTextLayers.length > 0) {
//     (createData as any).textLayers = {
//       create: incomingTextLayers.map((t) => ({
//         content: t.content,
//         color: t.color,
//         style: t.style,
//         x: t.x ?? 0,
//         y: t.y ?? 0,
//         scale: t.scale ?? 1,
//         rotate: t.rotate ?? 0,
//         z: t.z ?? 0,
//       })),
//     };
//   }
//
//   const card = await prisma.card.create({
//     data: createData,
//     select: { slug: true, editToken: true },
//   });
//
//   res.status(201).json(card);
// });

app.post("/cards", createCardLimiter, async (req, res, next) => {
  try {
    // const parsed = CreateCardSchema.safeParse(req.body); // [hardening] -> parseBody (same 400 shape)
    // if (!parsed.success) {
    //   return res.status(400).json({ error: parsed.error.flatten() });
    // }
    const data = parseBody(CreateCardSchema, req.body);

    const { scalars, themeId: requestedTheme, photoRows, stickerRows, textLayerRows } =
      toCardWriteData(data);
    const editToken = makeEditToken();

    // Reply link: only to an existing, publicly visible card.
    const parent = data.parentSlug
      ? await prisma.card.findFirst({
          where: publicCardWhere(data.parentSlug),
          // select: { id: true }, // [wp1] + themeId (reply inherits the theme)
          select: { id: true, themeId: true },
        })
      : null;

    // [wp1] Theme: explicit > parent's (replies) > "valentine". The parent's
    // bgUrl is never copied.
    const themeId: ThemeId =
      requestedTheme ?? (parent?.themeId as ThemeId | undefined) ?? "valentine";
    // [wp1] Product default: new cards expire after CARD_TTL_DAYS (0 = never).
    const expiresAt =
      env.cardTtlDays > 0
        ? new Date(Date.now() + env.cardTtlDays * 24 * 60 * 60 * 1000)
        : null;

    // Rely on the UNIQUE(slug) constraint instead of check-then-insert;
    // on a collision only the slug is regenerated.
    for (let attempt = 1; ; attempt++) {
      try {
        const card = await prisma.card.create({
          data: {
            ...scalars,
            themeId,
            expiresAt,
            slug: makeSlug(),
            // Only the hash is persisted; the plaintext column stays NULL for new cards.
            // editToken,
            editToken: null,
            editTokenHash: hashToken(editToken),
            ...(parent ? { parent: { connect: { id: parent.id } } } : {}),
            photos: { create: photoRows },
            stickers: { create: stickerRows },
            textLayers: { create: textLayerRows },
          },
          select: { slug: true },
        });
        res.set("Cache-Control", "no-store");
        return res.status(201).json({ slug: card.slug, editToken });
      } catch (e) {
        if (attempt < MAX_SLUG_ATTEMPTS && isUniqueViolationOn(e, "slug")) {
          continue;
        }
        throw e;
      }
    }
  } catch (e) {
    next(e);
  }
});

// [hardening] replaced: `include` returned every column, including editToken
// app.get("/cards/:slug", async (req, res) => {
//   const { slug } = req.params;
//
//   const card = await prisma.card.findUnique({
//     where: { slug },
//     include: {
//       photos: true,
//       stickers: true,
//       textLayers: true,
//     },
//   });
//
//   if (!card) return res.status(404).json({ error: "Not found" });
//   res.json(card);
// });

/** Public visibility: published and not expired (evaluated in the query). */
function publicCardWhere(slug: string): Prisma.CardWhereInput {
  return {
    slug,
    status: "PUBLISHED",
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
  };
}

app.get("/cards/:slug", async (req, res, next) => {
  try {
    const { slug } = req.params;

    // const card = await prisma.card.findUnique({ // [hardening] now filtered by status/expiry
    //   where: { slug },
    //   select: publicCardSelect,
    // });
    const card = await prisma.card.findFirst({
      where: publicCardWhere(slug),
      select: publicCardSelect,
    });

    if (!card) {
      res.set("Cache-Control", "no-store");
      return res.status(404).json({ error: "Not found" });
    }
    res.set("Cache-Control", "public, max-age=30, s-maxage=60");
    res.json(card);
  } catch (e) {
    next(e);
  }
});

// ============================================
// OWNER ENDPOINTS (Bearer edit token)
// ============================================
// Status codes: 401 missing/invalid token, 404 unknown slug,
// 403 valid token for a different card, 409 card is deleted/blocked.

// Owner writes: 30 per 15 minutes per IP (edits are cheap; separate budget from creates).
const ownerWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: "Too many edits, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

const manageCardSelect = {
  ...publicCardSelect,
  status: true,
  expiresAt: true,
  updatedAt: true,
  parent: { select: { slug: true } },
} satisfies Prisma.CardSelect;

/** Resolves :slug and checks the Bearer token owns it. Throws HttpError. */
async function requireOwnedCard(req: express.Request) {
  const slug = req.params.slug;
  if (typeof slug !== "string" || !SlugSchema.safeParse(slug).success) {
    throw new HttpError(404, "Not found");
  }
  if (!extractBearerToken(req.headers.authorization)) {
    throw new HttpError(401, "Missing or invalid edit token");
  }
  const target = await prisma.card.findUnique({
    where: { slug },
    select: { id: true, status: true },
  });
  if (!target) throw new HttpError(404, "Not found");

  const owner = await authenticateCard(req);
  if (!owner) throw new HttpError(401, "Missing or invalid edit token");
  if (owner.id !== target.id) {
    throw new HttpError(403, "Token does not belong to this card");
  }
  return target;
}

function assertEditable(status: string) {
  if (status === "DELETED" || status === "BLOCKED") {
    throw new HttpError(409, `Card is ${status.toLowerCase()}`);
  }
}

app.get("/cards/:slug/manage", async (req, res, next) => {
  try {
    const target = await requireOwnedCard(req);
    const card = await prisma.card.findUnique({
      where: { id: target.id },
      select: manageCardSelect,
    });
    res.set("Cache-Control", "no-store");
    res.json(card);
  } catch (e) {
    next(e);
  }
});

app.put("/cards/:slug", ownerWriteLimiter, async (req, res, next) => {
  try {
    const target = await requireOwnedCard(req);
    assertEditable(target.status);

    // Same schema + mapping as create (parentSlug is not editable).
    const data = parseBody(CardContentSchema, req.body);
    // const { scalars, photoRows, stickerRows, textLayerRows } = // [wp1] + themeId
    const { scalars, themeId, photoRows, stickerRows, textLayerRows } =
      toCardWriteData(data);

    // Replace children atomically; updatedAt is bumped by @updatedAt.
    const card = await prisma.$transaction(async (tx) => {
      await tx.cardPhoto.deleteMany({ where: { cardId: target.id } });
      await tx.cardSticker.deleteMany({ where: { cardId: target.id } });
      await tx.cardTextLayer.deleteMany({ where: { cardId: target.id } });
      return tx.card.update({
        where: { id: target.id },
        data: {
          ...scalars,
          ...(themeId ? { themeId } : {}), // [wp1] omitted -> keep stored theme
          photos: { create: photoRows },
          stickers: { create: stickerRows },
          textLayers: { create: textLayerRows },
        },
        select: manageCardSelect,
      });
    });

    res.set("Cache-Control", "no-store");
    res.json(card);
  } catch (e) {
    next(e);
  }
});

app.delete("/cards/:slug", ownerWriteLimiter, async (req, res, next) => {
  try {
    const target = await requireOwnedCard(req);
    if (target.status === "BLOCKED") {
      throw new HttpError(409, "Card is blocked");
    }
    // Soft delete only: the row (and uploaded media references) are kept.
    if (target.status !== "DELETED") {
      await prisma.card.update({
        where: { id: target.id },
        data: { status: "DELETED" },
      });
    }
    res.set("Cache-Control", "no-store");
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// ============================================
// [wp1] ABUSE REPORTS (no auth)
// ============================================

// 10 reports per 15 minutes per IP.
const reportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: "Too many reports, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Best-effort, per-process de-duplication so one client cannot reach the
// block threshold alone by repeating reports. Keys are hashes of (ip, slug);
// the oldest entries are evicted beyond REPORT_DEDUPE_MAX. Not shared across
// instances and reset on restart (a DB table would be the durable version).
const REPORT_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
const REPORT_DEDUPE_MAX = 50_000;
const recentReports = new Map<string, number>();

function isDuplicateReport(ip: string, slug: string): boolean {
  const key = hashToken(`${ip}\n${slug}`);
  const now = Date.now();
  const seen = recentReports.get(key);
  if (seen !== undefined && now - seen < REPORT_DEDUPE_TTL_MS) return true;
  recentReports.delete(key);
  recentReports.set(key, now);
  while (recentReports.size > REPORT_DEDUPE_MAX) {
    const oldest = recentReports.keys().next().value;
    if (oldest === undefined) break;
    recentReports.delete(oldest);
  }
  return false;
}

app.post("/cards/:slug/report", reportLimiter, async (req, res, next) => {
  try {
    const slug = req.params.slug;
    if (typeof slug !== "string" || !SlugSchema.safeParse(slug).success) {
      throw new HttpError(404, "Not found");
    }
    const card = await prisma.card.findFirst({
      where: publicCardWhere(slug),
      select: { id: true },
    });
    if (!card) throw new HttpError(404, "Not found");

    // Same 204 for duplicates, so the response reveals nothing.
    if (!isDuplicateReport(req.ip ?? "", slug)) {
      await prisma.card.update({
        where: { id: card.id },
        data: { reportCount: { increment: 1 } },
      });
      // Conditional update: safe under concurrent reports.
      await prisma.card.updateMany({
        where: {
          id: card.id,
          status: "PUBLISHED",
          reportCount: { gte: env.reportBlockThreshold },
        },
        data: { status: "BLOCKED" },
      });
    }
    res.set("Cache-Control", "no-store");
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// ============================================
// [wp1] LINK PREVIEWS: GET /s/:slug (server-rendered OG tags + redirect)
// ============================================
// Share this URL (API host) instead of the SPA URL so social apps get a
// preview. Helmet defaults stay on; only the CSP is replaced for this route
// (one hashed inline redirect script, nothing else loadable), and
// X-Robots-Tag keeps cards out of search engines.

app.get("/s/:slug", async (req, res, next) => {
  try {
    const slug = req.params.slug;
    const card = typeof slug === "string" && SlugSchema.safeParse(slug).success
      ? await prisma.card.findFirst({
          where: publicCardWhere(slug),
          select: { slug: true, themeId: true },
        })
      : null;

    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Content-Security-Policy", LINK_PREVIEW_CSP);
    res.set("X-Robots-Tag", "noindex, nofollow");

    if (!card) {
      res.set("Cache-Control", "no-store");
      return res.status(404).send(renderNotFoundHtml(env.publicWebUrl));
    }
    // Short cache: a deleted/blocked card's preview disappears quickly.
    res.set("Cache-Control", "public, max-age=60");
    res.status(200).send(
      renderCardPreviewHtml({
        slug: card.slug,
        themeId: card.themeId,
        webBase: env.publicWebUrl,
      }),
    );
  } catch (e) {
    next(e);
  }
});

// ============================================
// GLOBAL ERROR HANDLER - Must be LAST middleware
// ============================================

// 404 handler - for undefined routes
app.use((req, res) => {
  res.status(404).json({
    error: "Not found",
    message: `Route ${req.method} ${req.path} not found`,
    statusCode: 404,
  });
});

// Global error handler - catches all errors
app.use(
  (
    err: any,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    // Expected client errors (validation, auth, bad uploads): no stack logging.
    if (err instanceof HttpError) {
      return res.status(err.statusCode).json({
        error: err.details ?? err.message,
        statusCode: err.statusCode,
      });
    }

    // Log error for debugging (in production, use proper logging)
    console.error("Error:", err);

    // Multer file upload errors
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        error: "File too large",
        message: "The uploaded file exceeds the maximum allowed size of 10MB",
        statusCode: 413,
      });
    }

    if (err.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({
        error: "Invalid upload",
        message: "Unexpected file field or too many files",
        statusCode: 400,
      });
    }

    // Any other multer limit (field count/size, part count, ...)
    if (err instanceof multer.MulterError) {
      return res.status(400).json({
        error: "Invalid upload",
        message: err.message,
        statusCode: 400,
      });
    }

    // Prisma errors
    if (err.code === "P2002") {
      return res.status(409).json({
        error: "Conflict",
        message: "A record with this value already exists",
        statusCode: 409,
      });
    }

    if (err.code?.startsWith("P2")) {
      return res.status(400).json({
        error: "Database error",
        message: "Invalid request or data constraint violation",
        statusCode: 400,
      });
    }

    // Zod validation errors
    if (err.name === "ZodError") {
      return res.status(400).json({
        error: "Validation error",
        message: "Invalid request data",
        details: err.errors,
        statusCode: 400,
      });
    }

    // JSON parsing errors
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({
        error: "Invalid JSON",
        message: "Request body contains invalid JSON",
        statusCode: 400,
      });
    }

    // Payload too large
    if (err.type === "entity.too.large") {
      return res.status(413).json({
        error: "Payload too large",
        message: "Request body exceeds the maximum allowed size of 2MB",
        statusCode: 413,
      });
    }

    // Default error response - don't expose internal details in production
    const statusCode = err.statusCode || err.status || 500;
    const message =
      process.env.NODE_ENV === "production"
        ? "An unexpected error occurred"
        : err.message || "Internal server error";

    res.status(statusCode).json({
      error: err.name || "InternalServerError",
      message,
      statusCode,
      ...(process.env.NODE_ENV !== "production" && { stack: err.stack }),
    });
  },
);

// ============================================
// GRACEFUL SHUTDOWN & UNHANDLED ERRORS
// ============================================

// Defined before the handlers below reference it (was a TDZ hazard before).
let server: Server | undefined;

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason: any, promise: Promise<any>) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
  // In production, you might want to log this to an external service
});

// Handle uncaught exceptions: process state is undefined -> log and exit.
process.on("uncaughtException", (error: Error) => {
  console.error("Uncaught Exception:", error);
  process.exit(1);
});

// [hardening] replaced: did not wait for server.close, referenced `server`
// before its declaration, and had no forced-exit timeout.
// // Graceful shutdown on SIGTERM/SIGINT
// const gracefulShutdown = async (signal: string) => {
//   console.log(`\n${signal} received, starting graceful shutdown...`);
//
//   // Stop accepting new connections
//   server.close(() => {
//     console.log("HTTP server closed");
//   });
//
//   // Close database connections
//   await prisma.$disconnect();
//   console.log("Database connections closed");
//
//   process.exit(0);
// };

const SHUTDOWN_TIMEOUT_MS = 10_000;
let shuttingDown = false;

const gracefulShutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received, starting graceful shutdown...`);

  // Hard stop if in-flight requests/DB don't finish in time.
  setTimeout(() => {
    console.error("Graceful shutdown timed out, forcing exit");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  try {
    // Stop accepting new connections and wait for in-flight requests.
    if (server) {
      const s = server;
      await new Promise<void>((resolve, reject) => {
        s.close((err) => (err ? reject(err) : resolve()));
        s.closeIdleConnections();
      });
      console.log("HTTP server closed");
    }

    // Close database connections
    await prisma.$disconnect();
    console.log("Database connections closed");
    process.exit(0);
  } catch (err) {
    console.error("Error during shutdown:", err);
    process.exit(1);
  }
};

process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => void gracefulShutdown("SIGINT"));

// ============================================
// START SERVER
// ============================================

// const PORT = Number(process.env.PORT || 4000); // [hardening] read via ./env
const PORT = env.port;
server = app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
