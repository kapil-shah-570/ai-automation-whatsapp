'use client';
export const SettingRow = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <div className="flex gap-3"><span className="mt-0.5">{icon}</span><div className="flex-1">{children}</div></div>
);
