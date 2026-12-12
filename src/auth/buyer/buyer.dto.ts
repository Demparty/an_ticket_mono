import { requireText } from '../../platform/input/body.js';

const MAX_TOKEN_LENGTH = 4096;

export function parseGoogleLogin(body: unknown) {
  return { idToken: requireText(body, 'idToken', MAX_TOKEN_LENGTH) };
}

export function parseRefresh(body: unknown) {
  return requireText(body, 'refreshToken', MAX_TOKEN_LENGTH);
}
