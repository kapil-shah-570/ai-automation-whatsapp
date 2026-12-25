import { forwardRef, type InputHTMLAttributes } from 'react';
import type { LucideIcon } from 'lucide-react';
import { inputBase } from '@/components/ui/input-styles';
import { cn } from '@/lib/utils';

/** Text box with an icon on the left. Takes the props react-hook-form's register() gives. */
export const IconInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon: LucideIcon }>(({ icon: Icon, className, ...p }, ref) => (
  <div className="relative">
    <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
    <input ref={ref} className={cn(inputBase, 'h-10 pl-9', className)} {...p} />
  </div>
));
IconInput.displayName = 'IconInput';
