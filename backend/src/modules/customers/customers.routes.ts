import { Router } from 'express';
import { z } from 'zod';
import * as c from './customers.controller';
import * as v from './customers.validators';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler as h } from '../../common/utils/async-handler';
import { paginationSchema } from '../../common/utils/pagination';

export const customersRouter = Router();
customersRouter.use(authenticate);
const read = authorize('customers:read');
const write = authorize('customers:write');

customersRouter.get('/', read, validate({ query: v.listCustomersQuery }), h(c.list));
customersRouter.get('/facets', read, h(c.facets));
customersRouter.get('/duplicates', read, h(c.duplicates));
customersRouter.get('/export', authorize('customers:export'), validate({ query: v.listCustomersQuery.omit({ page: true, limit: true }) }), h(c.exportCsv));
customersRouter.post('/', write, validate({ body: v.createCustomerSchema }), h(c.create));
customersRouter.post('/bulk', write, validate({ body: v.bulkSchema }), h(c.bulk));
customersRouter.post('/merge', write, validate({ body: v.mergeSchema }), h(c.merge));
customersRouter.get('/:id', read, validate({ params: v.idParams }), h(c.get));
customersRouter.patch('/:id', write, validate({ params: v.idParams, body: v.updateCustomerSchema }), h(c.update));
customersRouter.delete('/:id', write, validate({ params: v.idParams }), h(c.remove));
customersRouter.post('/:id/restore', write, validate({ params: v.idParams }), h(c.restore));
customersRouter.get('/:id/timeline', read, validate({ params: v.idParams, query: paginationSchema.extend({ type: z.string().optional() }) }), h(c.timeline));
customersRouter.post('/:id/notes', write, validate({ params: v.idParams, body: v.noteSchema }), h(c.addNote));
customersRouter.patch('/:id/consent', write, validate({ params: v.idParams, body: v.consentSchema }), h(c.consent));
customersRouter.get('/:id/data-export', authorize('customers:export'), validate({ params: v.idParams }), h(c.dataExport));
