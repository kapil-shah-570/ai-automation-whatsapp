import type { ReactNode } from 'react';

/** Buttons bar that stays at the bottom of a long form. */
export const SubmitRow = ({ children }: { children: ReactNode }) => <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 border-t border-default bg-surface px-1 py-3">{children}</div>;
