import { Checkbox as CheckboxPrimitive, Dialog as DialogPrimitive, Select as SelectPrimitive, Switch as SwitchPrimitive } from 'radix-ui';
import { Check, ChevronDown, X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/services/cn';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn('h-9 rounded-md border bg-background px-3 text-sm placeholder:text-muted-foreground', className)} {...props} />;
}

export function Switch(props: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className="inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-border transition-colors data-[state=checked]:bg-primary"
      {...props}
    >
      <SwitchPrimitive.Thumb className="size-4 translate-x-0.5 rounded-full bg-foreground transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  );
}

export function Checkbox(props: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className="flex size-4 items-center justify-center rounded-[3px] border border-muted-foreground data-[state=checked]:border-primary data-[state=checked]:bg-primary"
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        <Check className="size-3 text-primary-foreground" strokeWidth={3} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

const ANY = 'any';

/** A select whose empty choice ("Any stakes") is reported as undefined. */
export function Select<T extends string>({ label, value, any, options, onChange }: {
  label: string;
  value: T | undefined;
  any?: string;
  options: { value: T; label: string }[];
  onChange: (value: T | undefined) => void;
}) {
  return (
    <SelectPrimitive.Root value={value ?? ANY} onValueChange={(v) => onChange(v === ANY ? undefined : (v as T))}>
      <SelectPrimitive.Trigger aria-label={label} className="inline-flex h-9 items-center gap-2 rounded-md border bg-background px-3 text-sm hover:bg-muted">
        <SelectPrimitive.Value />
        <ChevronDown className="size-4 text-muted-foreground" />
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content position="popper" sideOffset={4} className="z-50 max-h-80 min-w-(--radix-select-trigger-width) overflow-auto rounded-md border bg-popover p-1 shadow-lg">
          <SelectPrimitive.Viewport>
            {[...(any ? [{ value: ANY, label: any }] : []), ...options].map((o) => (
              <SelectPrimitive.Item key={o.value} value={o.value} className="flex cursor-pointer items-center justify-between gap-6 rounded px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-muted">
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check className="size-4" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function Dialog({ open, onOpenChange, title, description, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <DialogPrimitive.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className="fixed top-1/2 left-1/2 z-50 w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-popover p-5 shadow-xl"
        >
          <DialogPrimitive.Title className="pr-8 text-base font-semibold">{title}</DialogPrimitive.Title>
          {description && <DialogPrimitive.Description className="mt-1.5 text-muted-foreground">{description}</DialogPrimitive.Description>}
          <div className="mt-4">{children}</div>
          <DialogPrimitive.Close aria-label="Close" className="absolute top-4 right-4 rounded text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
