import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { inject } from 'vitest';

// In a worker, the database global-setup checked wins.
try {
  process.env.TEST_DATABASE_URL = inject('testDatabaseUrl');
} catch {
  // global-setup itself, in the main process
}
try {
  process.loadEnvFile('.env');
} catch {
  // CI provides variables directly
}
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl)
  throw new Error('TEST_DATABASE_URL is required for e2e tests');
// Suites truncate tables: refuse anything that is not named as a test database.
if (!new URL(databaseUrl).pathname.endsWith('_test'))
  throw new Error(
    'TEST_DATABASE_URL must name a database ending in _test; e2e wipes it',
  );
export const testDatabaseUrl = databaseUrl;
process.env.DATABASE_URL = testDatabaseUrl;
// The frontend origin the suites send; any other origin must be refused.
export const TEST_ORIGIN = 'https://ticket.test';
process.env.CORS_ORIGINS = TEST_ORIGIN;
// A throwaway ticket-link secret: links never outlive the run.
process.env.TICKET_TOKEN_SECRET ||= randomBytes(32).toString('base64url');
// A throwaway signing key unless .env names one; tokens never outlive the run.
process.env.JWT_PRIVATE_KEY ||= generateKeyPairSync('ed25519')
  .privateKey.export({ type: 'pkcs8', format: 'der' })
  .toString('base64');
// Suites set X-Forwarded-For to act as different buyers' IPs (D-22).
process.env.TRUST_PROXY = '1';
process.env.SALES_ENABLED = 'true';
// SMTP2GO is optional; tests inject a fake sender when needed.
process.env.SMTP2GO_API_KEY ||= '';
process.env.SMTP2GO_SENDER ||= '';
