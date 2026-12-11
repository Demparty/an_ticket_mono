import { ticketNumber } from './ticket-number.js';

it('pads to four digits and lets larger numbers grow', () => {
  expect(ticketNumber(7)).toBe('0007');
  expect(ticketNumber(12345)).toBe('12345');
});
