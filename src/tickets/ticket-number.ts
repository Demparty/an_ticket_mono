/** 7 → 0007 (D-34); past 9999 the number simply grows. */
export const ticketNumber = (n: number) => String(n).padStart(4, '0');
