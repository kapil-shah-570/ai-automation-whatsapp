'use client';
import { Printer } from 'lucide-react';

/** Opens the browser's print window (also used to save the page as a PDF). */
export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 text-muted hover:text-default print:hidden"><Printer className="h-4 w-4" /> Print or save as PDF</button>;
}
