/** True when `tz` is an IANA timezone the runtime understands (e.g. "Asia/Kathmandu"). */
export const isValidTimezone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
