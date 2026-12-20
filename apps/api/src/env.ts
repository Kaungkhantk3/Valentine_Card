// ============================================
// ENVIRONMENT LOADING & VALIDATION
// ============================================
// This module must be the FIRST import of src/index.ts so that missing
// configuration fails fast, before any Prisma/MinIO client is constructed.

import dotenv from "dotenv";

dotenv.config();

const isProduction = process.env.NODE_ENV === "production";

const requiredEnvVars = [
  "DATABASE_URL",
  "MINIO_ACCESS_KEY",
  "MINIO_SECRET_KEY",
  "MINIO_BUCKET",
  "MINIO_PUBLIC_BASE_URL",
  // In production the CORS allowlist must be explicit.
  ...(isProduction ? ["WEB_ORIGIN"] : []),
];

const missingEnvVars = requiredEnvVars.filter(
  (varName) => !process.env[varName],
);
if (missingEnvVars.length > 0) {
  console.error("❌ Missing required environment variables:");
  missingEnvVars.forEach((varName) => console.error(`   - ${varName}`));
  console.error("\nPlease create a .env file based on .env.example");
  process.exit(1);
}

function parseUrlOrExit(name: string, value: string): URL {
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
    return u;
  } catch {
    console.error(`❌ ${name} must be an absolute http(s) URL`);
    process.exit(1);
  }
}

// Validated as a URL so photo-URL validation can rely on it.
parseUrlOrExit("MINIO_PUBLIC_BASE_URL", process.env.MINIO_PUBLIC_BASE_URL!);

/**
 * TRUST_PROXY -> value for app.set("trust proxy", ...).
 * Default: false (do not trust X-Forwarded-For; rate limiting uses the socket IP).
 *   "false" | "0" | ""      -> false
 *   "true"                  -> true  (only if EVERY request passes through your proxy)
 *   "1", "2", ...           -> number of proxy hops to trust (recommended behind one LB: 1)
 *   anything else           -> passed through (e.g. "loopback" or "10.0.0.0/8, loopback")
 */
function parseTrustProxy(raw: string | undefined): boolean | number | string {
  const v = (raw ?? "").trim();
  if (v === "" || v === "false" || v === "0") return false;
  if (v === "true") return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

const DEV_WEB_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

/** WEB_ORIGIN is a comma-separated list of exact origins (scheme://host[:port]). */
function parseWebOrigins(raw: string | undefined): string[] {
  const list = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => parseUrlOrExit("WEB_ORIGIN", s).origin);
  if (list.length > 0) return list;
  // Only reachable outside production (required above in production).
  return DEV_WEB_ORIGINS;
}

export const env = {
  isProduction,
  port: Number(process.env.PORT || 4000),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  webOrigins: parseWebOrigins(process.env.WEB_ORIGIN),
  minio: {
    endPoint: process.env.MINIO_ENDPOINT || "localhost",
    port: Number(process.env.MINIO_PORT || 9000),
    useSSL: process.env.MINIO_USE_SSL === "true",
    accessKey: process.env.MINIO_ACCESS_KEY!,
    secretKey: process.env.MINIO_SECRET_KEY!,
    bucket: process.env.MINIO_BUCKET!,
    // Trailing slashes removed so `${publicBase}/${bucket}/...` is canonical.
    publicBase: process.env.MINIO_PUBLIC_BASE_URL!.replace(/\/+$/, ""),
  },
} as const;
