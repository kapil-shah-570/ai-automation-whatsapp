/**
 * OpenAPI 3 document. Paths are listed per module; request/response bodies follow the
 * envelope { success, data, meta? } | { success:false, error:{ code, message, details? } }.
 */
type Op = { tag: string; summary: string; auth?: boolean };
const paths: Record<string, Record<string, Op>> = {};
export const doc = (method: string, path: string, tag: string, summary: string, auth = true) => {
  (paths[path] ??= {})[method] = { tag, summary, auth };
};

import { apiCatalog } from './api-catalog';
for (const [m, p, t, s, a] of apiCatalog) doc(m, p, t, s, a);

export const openApiSpec = {
  openapi: '3.0.3',
  info: { title: 'AI Business Automation Platform API', version: '1.0.0', description: 'REST API. Authenticate with `Authorization: Bearer <accessToken>` obtained from /auth/login.' },
  servers: [{ url: '/api/v1' }],
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  paths: Object.fromEntries(
    Object.entries(paths).map(([p, ops]) => [
      p.replace(/:(\w+)/g, '{$1}'),
      Object.fromEntries(
        Object.entries(ops).map(([m, o]) => [
          m,
          {
            tags: [o.tag], summary: o.summary,
            ...(o.auth ? { security: [{ bearer: [] }] } : {}),
            parameters: [...p.matchAll(/:(\w+)/g)].map((x) => ({ name: x[1], in: 'path', required: true, schema: { type: 'string' } })),
            responses: { 200: { description: 'Success' }, 400: { description: 'Validation error' }, 401: { description: 'Unauthorized' }, 403: { description: 'Forbidden' } },
          },
        ]),
      ),
    ]),
  ),
};
