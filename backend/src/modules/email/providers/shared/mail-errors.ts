/** Turns a failed mail server connection into words that say what to change. */
export const explainMailError = (e: unknown, host: string, port?: number | string): string => {
  const err = e as { code?: string; responseCode?: number; message?: string; cert?: { subjectaltname?: string } };
  const text = err.message ?? String(e);
  if (err.code === 'ERR_TLS_CERT_ALTNAME_INVALID' || /altnames|certificate's/i.test(text)) {
    const names = certNames(err.cert?.subjectaltname ?? /altnames: (DNS:.+)$/.exec(text)?.[1]);
    return `The security certificate of ${host} is made for ${names.length ? names.slice(0, 3).join(', ') : 'another name'}. Enter that name as the server (cPanel → Email Accounts → Connect Devices shows it), or ask your host to add ${host} to the certificate.`;
  }
  if (/self.signed|unable to verify|CERT_HAS_EXPIRED|certificate has expired/i.test(`${err.code} ${text}`)) return `The security certificate of ${host} is not valid or has expired. Ask your email host to renew it (cPanel: SSL/TLS Status → Run AutoSSL).`;
  if (err.code === 'EAUTH' || err.responseCode === 535 || err.responseCode === 534) return `Login refused. Check the email address and password (some services need an app password). ${text}`;
  if (err.code === 'EDNS' || /ENOTFOUND|EAI_AGAIN|could not be found/.test(text)) return `The server ${host} was not found. Check the spelling.`;
  if (['ETIMEDOUT', 'ECONNREFUSED', 'ECONNECTION', 'EHOSTUNREACH'].includes(err.code ?? '') || /timeout|timed out|ECONNREFUSED/i.test(text)) return `Could not reach ${host}${port ? ` on port ${port}` : ''}. Check the server name, or try the other port (465 or 587).`;
  if (/wrong version number/i.test(text)) return `The port and the SSL setting do not match: use SSL on for port 465 and off for port 587.`;
  return text;
};
/** Host names listed in a certificate ("DNS:a.com, DNS:*.b.com"). */
export const certNames = (san?: string) => (san ?? '').split(',').map((s) => s.trim().replace(/^DNS:/, '')).filter((s) => /^[a-z0-9*.-]+\.[a-z]{2,}$/i.test(s));
