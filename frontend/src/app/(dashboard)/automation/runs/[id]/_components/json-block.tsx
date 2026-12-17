'use client';
export const JsonBlock = ({ value }: { value: unknown }) => <pre className="max-h-64 overflow-auto rounded bg-surface-2 p-2 text-xs">{JSON.stringify(value, null, 2)}</pre>;
