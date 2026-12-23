/** A voice-note bubble with its transcript underneath, as the app shows it. */
export function VoiceNote({ transcript, length }: { transcript: string; length: string }) {
  const bars = [4, 9, 6, 12, 7, 14, 10, 5, 11, 8, 13, 6, 9, 4, 7, 10, 5];
  return (
    <div className="flex max-w-[85%] flex-col items-start">
      <div className="rounded-2xl rounded-bl-md bg-surface px-3.5 py-2.5 shadow-sm dark:bg-[#1a2640]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--text)] text-[var(--bg)]"><span className="ml-0.5 h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-current" /></span>
          <span className="flex h-6 items-center gap-[2px]">{bars.map((h, i) => <span key={i} className="w-[3px] rounded-full bg-[var(--muted)]" style={{ height: h * 1.5 }} />)}</span>
          <span className="text-[10px] text-muted">{length}</span>
        </div>
        <p className="mt-2 border-t border-default pt-1.5 text-[12px] italic text-muted">“{transcript}”</p>
      </div>
    </div>
  );
}
