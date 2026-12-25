import { AuthGuard } from '@/components/layout/auth-guard';
import { PageTracker } from '@/components/layout/page-tracker';
import { Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { EscalationAlarm } from '@/components/layout/escalation-alarm';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <PageTracker />
      <div className="flex min-h-screen">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
        </div>
        <EscalationAlarm />
      </div>
    </AuthGuard>
  );
}
