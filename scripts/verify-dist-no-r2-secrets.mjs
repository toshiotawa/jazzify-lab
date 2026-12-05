#!/usr/bin/env node
/**
 * Ensures the Vite production bundle in dist/ contains no Cloudflare R2
 * credentials, S3 client code, or R2 API endpoints.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const TARGET_EXTENSIONS = new Set(['.js', '.mjs', '.html', '.css', '.json']);

const FORBIDDEN_LITERALS = [
  'VITE_CLOUDFLARE_ACCOUNT_ID',
  'VITE_CLOUDFLARE_ACCESS_KEY_ID',
  'VITE_CLOUDFLARE_SECRET_ACCESS_KEY',
  '.r2.cloudflarestorage.com',
  '@aws-sdk/client-s3',
  '@aws-sdk/s3-request-presigner',
  'PutObjectCommand',
  'DeleteObjectsCommand',
];

const SECRET_ENV_NAMES = [
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'VITE_CLOUDFLARE_ACCESS_KEY_ID',
  'VITE_CLOUDFLARE_SECRET_ACCESS_KEY',
];

const walkFiles = (dirPath) => {
  const results = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile() && TARGET_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      results.push(fullPath);
    }
  }
  return results;
};

if (!fs.existsSync(DIST_DIR) || !fs.statSync(DIST_DIR).isDirectory()) {
  console.error('[verify-dist-no-r2-secrets] dist/ directory not found. Run build first.');
  process.exit(1);
}

const activeSecrets = SECRET_ENV_NAMES.map((name) => ({
  name,
  value: (process.env[name] || '').trim(),
})).filter((item) => item.value.length >= 8);

const files = walkFiles(DIST_DIR);
const violations = [];

for (const filePath of files) {
  const relPath = path.relative(process.cwd(), filePath);
  const content = fs.readFileSync(filePath, 'utf8');

  for (const literal of FORBIDDEN_LITERALS) {
    if (content.includes(literal)) {
      violations.push(`${relPath}: contains forbidden token "${literal}"`);
    }
  }

  for (const secret of activeSecrets) {
    if (content.includes(secret.value)) {
      violations.push(`${relPath}: contains value of environment variable ${secret.name}`);
    }
  }
}

if (violations.length > 0) {
  console.error('[verify-dist-no-r2-secrets] FAILED: R2 secrets or S3 client references found in dist/:');
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  process.exit(1);
}

console.log(
  `[verify-dist-no-r2-secrets] OK: scanned ${files.length} files in dist/ (0 forbidden tokens, ${activeSecrets.length} env secrets checked).`,
);
