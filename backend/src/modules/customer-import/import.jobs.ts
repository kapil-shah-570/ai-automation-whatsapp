import { registerProcessor } from '../../queue/registry';
import { QUEUES } from '../../queue/queues';
import { processImport } from './import.processor';

export const registerImportJobs = () => {
  registerProcessor(QUEUES.imports, 'process', processImport);
};
