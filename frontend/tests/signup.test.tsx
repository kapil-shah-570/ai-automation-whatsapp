import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CodeInput } from '@/app/(auth)/register/_components/code-input';
import { PhoneField } from '@/app/(auth)/register/_components/phone-field';
import { PasswordStrength } from '@/app/(auth)/register/_components/password-strength';

function CodeHarness({ onComplete }: { onComplete: (c: string) => void }) {
  const [v, setV] = useState('      ');
  return <><CodeInput value={v} onChange={setV} onComplete={onComplete} /><output data-testid="v">{v}</output></>;
}
function PhoneHarness() {
  const [country, setCountry] = useState('NP');
  const [phone, setPhone] = useState('');
  return <><PhoneField country={country} phone={phone} onCountry={setCountry} onPhone={setPhone} /><output data-testid="c">{country}</output></>;
}

describe('signup code boxes', () => {
  it('moves along as digits are typed and submits when full', async () => {
    const done = vi.fn();
    render(<CodeHarness onComplete={done} />);
    await userEvent.keyboard('12345');
    expect(screen.getByLabelText('Digit 6')).toHaveFocus();
    await userEvent.keyboard('6');
    expect(done).toHaveBeenCalledWith('123456');
  });

  it('takes a pasted code whole, and Backspace keeps the other boxes in place', async () => {
    const done = vi.fn();
    render(<CodeHarness onComplete={done} />);
    await userEvent.click(screen.getByLabelText('Digit 1'));
    await userEvent.paste('Code: 987 654');
    expect(done).toHaveBeenCalledWith('987654');
    await userEvent.click(screen.getByLabelText('Digit 3'));
    await userEvent.keyboard('{Backspace}');
    expect(screen.getByTestId('v').textContent).toBe('98 654');
  });
});

describe('signup phone field', () => {
  it('shows the number that will be saved', async () => {
    render(<PhoneHarness />);
    await userEvent.type(screen.getByRole('textbox'), '9812345678');
    expect(screen.getByText('+977 9812345678')).toBeInTheDocument();
  });

  it('switches country when a full +number is typed', async () => {
    render(<PhoneHarness />);
    await userEvent.type(screen.getByRole('textbox'), '+91 98765 43210');
    expect(screen.getByTestId('c').textContent).toBe('IN');
    expect(screen.getByText('+91 9876543210')).toBeInTheDocument();
  });

  it('lets people search the country list', async () => {
    render(<PhoneHarness />);
    await userEvent.click(screen.getByRole('button', { name: /country code/i }));
    await userEvent.keyboard('united king{Enter}');
    expect(screen.getByTestId('c').textContent).toBe('GB');
  });
});

describe('password strength', () => {
  it('ticks the rules the server checks', () => {
    const { rerender } = render(<PasswordStrength value="abc" />);
    expect(screen.getByText('Too weak')).toBeInTheDocument();
    rerender(<PasswordStrength value="StrongPass123" />);
    expect(screen.getByText('Good')).toBeInTheDocument();
    rerender(<PasswordStrength value="StrongPass123!" />);
    expect(screen.getByText('Strong')).toBeInTheDocument();
  });
});
