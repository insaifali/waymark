import { config } from 'dotenv';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 does not load .env files by itself.
config({ path: '.env.local', quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
    // Optional: only `prisma migrate dev` uses it (created by prisma/init-shadow.sql in Docker).
    ...(process.env.SHADOW_DATABASE_URL
      ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL }
      : {}),
  },
});
