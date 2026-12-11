import { Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

const MIN_SECRET_LENGTH = 32;

/**
 * TICKET_TOKEN_SECRET, which signs ticket links (D-35) and keys stored IP addresses (D-42): at least 32
 * characters, required in production. Unset elsewhere it is random per process, so ticket links die and the
 * running rate-limit windows restart with it.
 */
export function serverSecret(env: NodeJS.ProcessEnv = process.env): Buffer {
  const raw = env.TICKET_TOKEN_SECRET?.trim();
  if (!raw && env.NODE_ENV === 'production')
    throw new Error('TICKET_TOKEN_SECRET is required in production');
  if (raw && raw.length < MIN_SECRET_LENGTH)
    throw new Error(
      `TICKET_TOKEN_SECRET must be at least ${String(MIN_SECRET_LENGTH)} characters`,
    );
  if (raw) return Buffer.from(raw);
  // A staging host without NODE_ENV=production lands here too: say so.
  new Logger('ServerSecret').warn(
    'TICKET_TOKEN_SECRET is not set; ticket links and IP keys are random per process',
  );
  return randomBytes(MIN_SECRET_LENGTH);
}
