import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const port = Number(process.env.PORT ?? 3001);

export const config = {
  host: process.env.HOST ?? '127.0.0.1',
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: process.env.DATABASE_URL ?? 'file:./dev.db',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  resumeStorageDir: path.resolve(
    __dirname,
    '..',
    process.env.RESUME_STORAGE_DIR ?? './data/resumes'
  ),
  dataDir: path.resolve(__dirname, '..', './data'),
  frontendDistDir: path.resolve(
    __dirname,
    '..',
    process.env.FRONTEND_DIST_DIR ?? '../frontend/dist'
  ),
  basicAuth: {
    user: process.env.BASIC_AUTH_USER ?? '',
    pass: process.env.BASIC_AUTH_PASS ?? '',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI ?? `http://localhost:${port}/api/gmail/callback`,
    tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY ?? '',
  },
};
