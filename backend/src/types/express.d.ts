import type { Role } from '../modules/permissions/permissions';

export interface AuthContext {
  userId: string;
  orgId: string;
  role: Role;
  email: string;
}

declare global {
   
  namespace Express {
    interface Request {
      auth?: AuthContext;
      requestId?: string;
      /** Parsed & validated query string (Express 5 req.query is read-only). */
      vquery?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
      rawBody?: Buffer;
    }
  }
}
export {};
