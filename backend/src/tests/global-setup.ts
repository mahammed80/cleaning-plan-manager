import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Integration tests run against a freshly seeded database. This wipes the
 * configured Supabase project's demo data — only point backend/.env at a
 * development or test project when running `pnpm test`.
 */
export default function globalSetup(): void {
  const backendRoot = fileURLToPath(new URL('../..', import.meta.url));
  try {
    execFileSync('pnpm', ['exec', 'tsx', 'src/scripts/seed.ts'], {
      cwd: backendRoot,
      env: process.env,
      stdio: 'pipe',
      timeout: 180_000,
    });
  } catch (error) {
    const failure = error as { stdout?: Buffer; stderr?: Buffer; message?: string };
    console.error(failure.stdout?.toString() ?? '');
    console.error(failure.stderr?.toString() ?? failure.message ?? '');
    throw new Error('Seeding the test database failed.');
  }
}
