import { corsOrigins, listenPort, trustedProxies } from './app.setup.js';
import { AccessTokens } from './auth/access-token.js';
import { apiDocsEnabled } from './docs/api-docs.js';
import { GoogleIdTokenVerifier } from './auth/buyer/google-id-token.js';
import { Smtp2Go } from './email/smtp2go.js';
import { CallbackSignature } from './payments/callback-signature.js';
import { VerifyMn } from './payments/verify-mn.js';
import { onlineSalesEnabled } from './platform/online-sales.js';
import { TicketLinks } from './tickets/ticket-links.js';

/**
 * Every environment rule, checked once before any module is built, so a bad deploy names all its
 * mistakes in one error instead of one per restart. Each rule stays with the code that reads the
 * variable; this only runs them all.
 */
const ENV_RULES: ((env: NodeJS.ProcessEnv) => unknown)[] = [
  (env) => {
    if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  },
  listenPort,
  corsOrigins,
  trustedProxies,
  apiDocsEnabled,
  onlineSalesEnabled,
  (env) => AccessTokens.fromEnv(env),
  (env) => VerifyMn.fromEnv(env),
  (env) => CallbackSignature.fromEnv(env),
  (env) => TicketLinks.fromEnv(env),
  (env) => Smtp2Go.fromEnv(env),
  (env) => GoogleIdTokenVerifier.fromEnv(env),
];

/** ConfigModule's validate hook: returns the environment unchanged, or throws every broken rule at once. */
export function validateEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const problems: string[] = [];
  for (const rule of ENV_RULES) {
    try {
      rule(env);
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (problems.length > 0)
    throw new Error(`Invalid environment:\n- ${problems.join('\n- ')}`);
  return env;
}
