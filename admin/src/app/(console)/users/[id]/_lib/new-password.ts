const SETS = ['abcdefghijkmnpqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789']; // without look-alikes such as l, 1, O and 0
const pick = (chars: string) => {
  // Skips the uneven end of the range, so every character is equally likely.
  const limit = 256 - (256 % chars.length);
  for (;;) { const n = crypto.getRandomValues(new Uint8Array(1))[0]!; if (n < limit) return chars[n % chars.length]!; }
};

/** A random 14-character password that passes the password rules. */
export const newPassword = (): string => {
  const p = Array.from({ length: 14 }, () => pick(SETS.join(''))).join('');
  return SETS.every((s) => [...s].some((c) => p.includes(c))) ? p : newPassword();
};
