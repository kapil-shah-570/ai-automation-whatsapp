import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/lib/permissions', () => ({ usePermission: () => () => true }));
import { ContactFilesView } from '@/app/(dashboard)/customers/_components/contact-files-view';

afterEach(cleanup);
const file = (n: number, status: 'completed' | 'processing' = 'completed') => ({ _id: `f${n}`, fileName: `list-${n}.xlsx`, fileKind: 'xlsx' as const, status, createdAt: '2026-12-29T00:00:00Z', contacts: n });

describe('Contacts: Excel files', () => {
  it('shows each file by name with its contact count, linking to only its contacts', () => {
    render(<ContactFilesView data={{ total: 9, withoutFile: 0, files: [file(1), file(2, 'processing')] }} />);
    const one = screen.getByRole('link', { name: /list-1\.xlsx/ });
    expect(one.getAttribute('href')).toBe('/customers?file=f1');
    expect(one.textContent).toContain('1 contact');
    expect(screen.getByRole('link', { name: /list-2\.xlsx/ }).textContent).toMatch(/processing/i);
    expect(screen.getByRole('link', { name: /All contacts/ }).getAttribute('href')).toBe('/customers?file=all');
    expect(screen.queryByText('Added without a file')).toBeNull();
  });
});
