import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DataTable } from '@/components/tables/data-table';
import { RuleBuilder } from '@/components/shared/rule-builder';
import { StatusBadge } from '@/components/ui/status-badge';
import type { RuleSet } from '@/types/api';

describe('DataTable', () => {
  const columns = [{ key: 'name', header: 'Name', cell: (r: { id: string; name: string }) => r.name, sortable: true }];
  it('renders rows and handles selection + sort', () => {
    const onSel = vi.fn();
    const onSort = vi.fn();
    render(<DataTable columns={columns} rows={[{ id: '1', name: 'Alice' }, { id: '2', name: 'Bob' }]} rowKey={(r) => r.id} selectable selected={[]} onSelectedChange={onSel} sort="name" onSortChange={onSort} />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Select all rows'));
    expect(onSel).toHaveBeenCalledWith(['1', '2']);
    fireEvent.click(screen.getByRole('button', { name: /name/i }));
    expect(onSort).toHaveBeenCalledWith('-name');
  });
  it('shows empty state', () => {
    render(<DataTable columns={columns} rows={[]} rowKey={(r) => r.id} />);
    expect(screen.getByText('No records found')).toBeInTheDocument();
  });
  it('shows pagination info', () => {
    render(<DataTable columns={columns} rows={[{ id: '1', name: 'A' }]} rowKey={(r) => r.id} meta={{ page: 2, limit: 10, total: 25, pages: 3 }} onPageChange={() => {}} />);
    expect(screen.getByText('11–20 of 25')).toBeInTheDocument();
  });
});

describe('RuleBuilder', () => {
  it('adds and removes conditions', () => {
    let value: RuleSet = { match: 'all', conditions: [] };
    const onChange = vi.fn((v: RuleSet) => { value = v; });
    const { rerender } = render(<RuleBuilder value={value} onChange={onChange} />);
    fireEvent.click(screen.getByText('Add condition'));
    expect(value.conditions).toHaveLength(1);
    rerender(<RuleBuilder value={value} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Remove condition'));
    expect(value.conditions).toHaveLength(0);
  });
});

describe('StatusBadge', () => {
  it('humanizes status', () => {
    render(<StatusBadge status="pending_approval" />);
    expect(screen.getByText('Pending Approval')).toBeInTheDocument();
  });
});
