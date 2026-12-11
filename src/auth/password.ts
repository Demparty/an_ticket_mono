import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);

// OWASP minimum for argon2id: 19 MiB, 2 passes, 1 lane. Stored in the hash, so raising it later keeps old hashes valid.
const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 };
const PHC =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** NIST 800-63B: length, not composition rules. */
export const MIN_PASSWORD_LENGTH = 10;
/** Bounds the hashing cost one request can cause. */
export const MAX_PASSWORD_LENGTH = 1024;

const unpaddedBase64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');

/** Argon2id in PHC string form: `$argon2id$v=19$m=…,t=…,p=…$salt$hash`. */
export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const tag = await argon2Async('argon2id', {
    message: password,
    nonce,
    ...PARAMS,
  });
  return `$argon2id$v=19$m=${String(PARAMS.memory)},t=${String(PARAMS.passes)},p=${String(PARAMS.parallelism)}$${unpaddedBase64(nonce)}$${unpaddedBase64(tag)}`;
}

let dummyHash: Promise<string> | undefined;

/**
 * True when `password` matches `hash`. A missing or malformed hash still costs one hash computation,
 * so an unknown email answers as slowly as a wrong password.
 */
export async function verifyPassword(
  password: string,
  hash: string | null,
): Promise<boolean> {
  const match = hash ? PHC.exec(hash) : null;
  if (!match) {
    dummyHash ??= hashPassword('timing-equaliser-not-a-password');
    await verifyPassword(password, await dummyHash);
    return false;
  }
  const [, memory, passes, parallelism, salt, expected] = match;
  const expectedTag = Buffer.from(expected, 'base64');
  const tag = await argon2Async('argon2id', {
    message: password,
    nonce: Buffer.from(salt, 'base64'),
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expectedTag.length,
  });
  return timingSafeEqual(tag, expectedTag);
}
