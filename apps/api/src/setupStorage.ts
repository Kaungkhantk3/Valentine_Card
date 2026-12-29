// One-off setup for the photo bucket. Safe to run again.
//   dev:        npm run storage:setup
//   production: node dist/setupStorage.js   (run by docker-compose.prod.yml)
//
// Creates the bucket if it is missing and allows anonymous *read* of the
// prefixes the app writes. Listing, writing and deleting stay private.
// Note: this replaces any bucket policy already set on MINIO_BUCKET.
import { env } from "./env";
import { Client } from "minio";

const PUBLIC_PREFIXES = ["photos", "backgrounds", "cards"];
const ATTEMPTS = 30;

const { bucket, endPoint, port, useSSL, accessKey, secretKey } = env.minio;
const client = new Client({ endPoint, port, useSSL, accessKey, secretKey });

async function setup() {
  if (!(await client.bucketExists(bucket))) await client.makeBucket(bucket);
  await client.setBucketPolicy(
    bucket,
    JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Effect: "Allow",
          Principal: "*",
          Action: ["s3:GetObject"],
          Resource: PUBLIC_PREFIXES.map((p) => `arn:aws:s3:::${bucket}/${p}/*`),
        },
      ],
    }),
  );
}

// The storage server may still be starting, so retry for up to a minute.
for (let attempt = 1; ; attempt++) {
  try {
    await setup();
    console.log(`Bucket "${bucket}" is ready`);
    break;
  } catch (e) {
    if (attempt === ATTEMPTS) {
      console.error(`Could not set up bucket "${bucket}":`, e);
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}
