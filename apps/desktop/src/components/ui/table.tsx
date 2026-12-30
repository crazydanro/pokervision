import type { ComponentProps } from 'react';
import { cn } from '@/services/cn';

export const Table = ({ className, ...props }: ComponentProps<'table'>) => (
  <div className="overflow-x-auto">
    <table className={cn('w-full text-left text-sm', className)} {...props} />
  </div>
);
export const Th = ({ className, ...props }: ComponentProps<'th'>) => (
  <th className={cn('h-9 border-b px-3 first:pl-4 last:pr-4 text-xs font-medium whitespace-nowrap text-muted-foreground', className)} {...props} />
);
export const Td = ({ className, ...props }: ComponentProps<'td'>) => (
  <td className={cn('border-b border-border/60 px-3 py-2 first:pl-4 last:pr-4 whitespace-nowrap', className)} {...props} />
);
/** Numeric cells line up on the right with equal-width digits. */
export const num = 'text-right tabular-nums';
