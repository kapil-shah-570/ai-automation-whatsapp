import { MockFrame } from './mock-frame';

const STEPS = [
  { label: 'Sent', pct: 100 },
  { label: 'Delivered', pct: 97 },
  { label: 'Read', pct: 78 },
  { label: 'Replied', pct: 21 },
];

/** A WhatsApp campaign's results, step by step. Sample data. */
export function CampaignMock() {
  return (
    <MockFrame title="Campaign" meta="WhatsApp">
      <div className="px-4 pb-5 pt-4">
        <p className="text-[15px] font-semibold">Dashain stay offer</p>
        <p className="text-[12px] text-muted">To: guests who opted in · quiet hours 9pm–8am respected</p>
        <div className="mt-5 space-y-3.5">
          {STEPS.map((s) => (
            <div key={s.label} className="grid grid-cols-[72px_1fr_40px] items-center gap-3 text-[12px]">
              <span className="text-muted">{s.label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-[var(--text)]" style={{ width: `${s.pct}%`, opacity: 0.35 + s.pct / 160 }} /></span>
              <span className="text-right font-mono tabular-nums">{s.pct}%</span>
            </div>
          ))}
        </div>
        <div className="mt-5 rounded-xl border border-default bg-surface-2/50 p-3 text-[12px] leading-relaxed">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted">Template</span>
          <p className="mt-1">Namaste {'{{1}}'}! Celebrate Dashain by the lake: 20% off two nights or more until Oct 15. Reply YES to book.</p>
        </div>
      </div>
    </MockFrame>
  );
}
