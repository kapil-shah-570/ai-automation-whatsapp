/** Colours and labels of workflow run and step statuses. */
export const RUN_TONES = { running: 'blue', waiting: 'yellow', waiting_approval: 'purple', completed: 'green', failed: 'red', cancelled: 'gray' } as const;
export const RUN_LABELS: Record<string, string> = { running: 'Running', waiting: 'Waiting', waiting_approval: 'Awaiting approval', completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled' };
export const STEP_TONES = { success: 'green', failed: 'red', skipped: 'gray', waiting: 'yellow', running: 'blue' } as const;
