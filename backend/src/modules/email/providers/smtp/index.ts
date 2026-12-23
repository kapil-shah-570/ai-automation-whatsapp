export { smtpProvider } from './smtp.provider';
export { sendViaSmtp, smtpSend, smtpTransport } from './smtp.sender';
export { classifySmtpError, closeSmtpPools, dropSmtpPool, pooledSmtp, smtpSingle, type SmtpErrorInfo, type SmtpSettings } from './smtp-pool';
