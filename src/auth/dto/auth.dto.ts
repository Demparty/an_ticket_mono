import { requireText } from '../../platform/input/body.js';
import { parseEmail, parseNewPassword, parsePassword } from './credentials.js';

export function parseLogin(body: unknown) {
  return { email: parseEmail(body), password: parsePassword(body, 'password') };
}

export function parseRefresh(body: unknown) {
  return requireText(body, 'refreshToken', 512);
}

export function parsePasswordChange(body: unknown) {
  return {
    currentPassword: parsePassword(body, 'currentPassword'),
    newPassword: parseNewPassword(body, 'newPassword'),
  };
}
