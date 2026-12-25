import type { Role } from '../modules/permissions/permissions';

export interface AuthContext {
  userId: string;
  orgId: string;
  role: Role;
  email: string;
  /** The .env admin account: may see signups of every organization. */
  platformOwner?: boolean;
}

declare global {
   
  namespace Express {
    interface Request {
      auth?: AuthContext;
      requestId?: string;
      /** Set once this request has its own audit log entry. */
      audited?: boolean;
      /** Set once activity recording is attached, so a second authenticate() does not record twice. */
      tracked?: boolean;
      /** Parsed & validated query string (Express 5 req.query is read-only). */
      vquery?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
      rawBody?: Buffer;
    }
  }
}
export {};
