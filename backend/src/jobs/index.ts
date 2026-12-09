/**
 * Imports every module's job processors and event subscriptions so they self-register.
 * Used by the worker process and, when RUN_WORKERS_IN_API=true, the API process.
 * `schedulers` installs repeatable (cron) jobs; only one process type should do it, but it is idempotent.
 */
export const registerAllJobs = async (_opts: { schedulers?: boolean } = {}) => {
  // Modules append their registrations here as they are implemented.
};
