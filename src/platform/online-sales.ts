import { Problem } from './problems/problem.js';

export function onlineSalesEnabled(env = process.env): boolean {
  const value = env.SALES_ENABLED;
  if (value !== undefined && value !== 'true' && value !== 'false')
    throw new Error('SALES_ENABLED must be true or false');
  return value !== 'false';
}

export function requireOnlineSales() {
  if (!onlineSalesEnabled()) throw new Problem(503, 'sales_paused');
}
