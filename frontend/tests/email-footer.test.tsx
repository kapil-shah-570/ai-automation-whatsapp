import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FooterTab } from '@/components/email/footer';
import { useAuthStore } from '@/stores/auth-store';
import type { Me } from '@/types/api';

vi.mock('@/components/email/footer/logo-file', () => ({ logoToPng: async () => 'cG5n' }));

const footer = { enabled: false, style: 'simple', align: 'center', color: '', textColor: '', showLogo: false, logo: '', onReplies: true, name: 'Acme', tagline: '', phone: '', whatsapp: '', email: '', websites: [], address: '', note: '', social: {} };
let put: Record<string, unknown> | null = null;
const show = (permissions: string[]) => {
  useAuthStore.setState({ accessToken: 't', status: 'authenticated', me: { user: { id: 'b' }, permissions } as unknown as Me });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FooterTab /></QueryClientProvider>);
};
beforeEach(() => {
  put = null;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') put = JSON.parse(String(init.body));
    const data = url.includes('/logo') ? { logo: 'key1' } : url.includes('/preview') ? { html: '<p>with footer</p>', text: '', hasFooter: true } : { footer: put ?? footer, brand: {}, saved: !!put };
    return new Response(JSON.stringify({ success: true, data }), { headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('email footer design', () => {
  it('designs a branding footer, shows it live and saves it switched on', async () => {
    show(['campaigns:read', 'email:manage']);
    await userEvent.click(await screen.findByRole('radio', { name: /Branding/ }));
    await userEvent.type(screen.getByLabelText('Phone'), '+977 1');
    await userEvent.type(screen.getByLabelText('Websites'), 'a.test{enter}b.test');
    await userEvent.type(screen.getByLabelText('Band colour'), '#FF8800');
    await userEvent.selectOptions(screen.getByLabelText('Position'), 'right');
    await userEvent.upload(screen.getByLabelText('Upload logo'), new File(['x'], 'logo.png', { type: 'image/png' }));
    expect(await screen.findByRole('switch', { name: 'Show logo' })).toBeChecked();
    await waitFor(() => expect(screen.getByTitle('Email preview')).toHaveAttribute('srcdoc', '<p>with footer</p>'));
    await userEvent.click(screen.getByRole('button', { name: 'Save footer' }));
    await waitFor(() => expect(put).toMatchObject({ enabled: true, style: 'branded', name: 'Acme', phone: '+977 1', color: '#ff8800', websites: ['a.test', 'b.test'], align: 'right', showLogo: true, logo: 'key1' }));
  });

  it('people who are not admins can only look', async () => {
    show(['campaigns:read']);
    expect(await screen.findByText('Only an admin can change the footer.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save footer' })).toBeNull();
  });
});
