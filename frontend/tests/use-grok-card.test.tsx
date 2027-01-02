import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UseGrokCard } from '@/app/(dashboard)/ai-setup/_components/use-grok-card';

afterEach(cleanup);

describe('UseGrokCard', () => {
  it('asks to connect Grok first', () => {
    render(<UseGrokCard connected={false} replies="gemini" onUse={vi.fn()} />);
    expect(screen.getByRole('link', { name: /connect grok/i }).getAttribute('href')).toBe('/integrations');
  });
  it('one press makes Grok answer customers', () => {
    const onUse = vi.fn();
    render(<UseGrokCard connected replies="gemini" onUse={onUse} />);
    expect(screen.getByText(/Google Gemini answers your customers/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /use grok for customer replies/i }));
    expect(onUse).toHaveBeenCalledOnce();
  });
  it('says so when Grok already answers', () => {
    render(<UseGrokCard connected replies="grok" onUse={vi.fn()} />);
    expect(screen.getByText('Grok answers your customers.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
