export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
export const BadRequest = (msg = 'Bad request', details?: unknown) => new AppError(400, 'BAD_REQUEST', msg, details);
export const Unauthorized = (msg = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', msg);
export const Forbidden = (msg = 'You do not have permission to perform this action') => new AppError(403, 'FORBIDDEN', msg);
export const NotFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const Conflict = (msg = 'Conflict', details?: unknown) => new AppError(409, 'CONFLICT', msg, details);
export const Unprocessable = (msg: string, details?: unknown) => new AppError(422, 'UNPROCESSABLE', msg, details);
/** An external integration is not configured / credentials missing. */
export const IntegrationNotConfigured = (name: string, details?: unknown, message?: string) =>
  new AppError(424, 'INTEGRATION_NOT_CONFIGURED', message ?? `${name} is not connected yet. Connect it on the Connections page.`, details);
export const ProviderError = (provider: string, msg: string, details?: unknown) =>
  new AppError(502, 'PROVIDER_ERROR', `${provider}: ${msg}`, details);
