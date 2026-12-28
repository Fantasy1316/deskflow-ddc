import * as React from 'react'
import * as SelectPrimitive from '@radix-ui/react-select'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as SliderPrimitive from '@radix-ui/react-slider'
import { cva, type VariantProps } from 'class-variance-authority'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'
import { t } from '../../i18n'

/* ---------------- Pill Button (Purge / Bodian style, zero shadow) ---------------- */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:opacity-88',
        soft: 'bg-secondary text-secondary-foreground hover:bg-accent',
        outline: 'border border-input bg-card text-foreground hover:bg-muted',
        ghost: 'text-muted-foreground hover:bg-secondary hover:text-foreground',
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3.5 text-[13px]',
        xs: 'h-7 px-3 text-[12px]',
        icon: 'h-8 w-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

/* ---------------- Card (Flat white, window-matched 8px radius) ---------------- */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-lg border border-border bg-card text-card-foreground', className)}
      {...props}
    />
  )
}

/* ---------------- Badge ---------------- */
export function Badge({
  className,
  variant = 'secondary',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: 'solid' | 'secondary' | 'outline' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium tabular-nums',
        variant === 'solid' && 'bg-primary text-primary-foreground',
        variant === 'secondary' && 'bg-secondary text-foreground',
        variant === 'outline' && 'border border-border bg-card text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

/* ---------------- Switch (Radix) ---------------- */
export function Switch({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block h-4 w-4 rounded-full bg-card transition-transform data-[state=checked]:translate-x-[18px] data-[state=unchecked]:translate-x-[2px]',
        )}
      />
    </SwitchPrimitive.Root>
  )
}

/* ---------------- Slider (Radix, Flat Monochrome) ---------------- */
export function Slider({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root
      className={cn(
        'relative flex w-full touch-none select-none items-center cursor-pointer data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-input">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block h-3.5 w-3.5 rounded-full border-[1.5px] border-primary bg-card transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40" />
    </SliderPrimitive.Root>
  )
}

/* ---------------- Tabs (Flat Pill Segmented with Smooth Sliding Indicator) ---------------- */
export const Tabs = TabsPrimitive.Root

export function TabsList({
  className,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  const listRef = React.useRef<HTMLDivElement>(null)
  const [pill, setPill] = React.useState<{ left: number; width: number; animated: boolean }>({
    left: 0,
    width: 0,
    animated: false,
  })

  React.useLayoutEffect(() => {
    const el = listRef.current
    if (!el || typeof MutationObserver === 'undefined') return

    let initialized = false
    const sync = (animated: boolean) => {
      const active = el.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
      if (!active) return
      setPill({
        left: active.offsetLeft,
        width: active.offsetWidth,
        animated: animated && initialized,
      })
      initialized = true
    }

    sync(false)

    const mo = new MutationObserver(() => sync(true))
    mo.observe(el, { attributes: true, subtree: true, attributeFilter: ['data-state'] })

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => sync(false)) : null
    ro?.observe(el)

    return () => {
      mo.disconnect()
      ro?.disconnect()
    }
  }, [])

  return (
    <TabsPrimitive.List
      ref={listRef}
      className={cn(
        'relative inline-flex h-9 items-center rounded-full bg-secondary p-1 text-muted-foreground',
        className,
      )}
      {...props}
    >
      {pill.width > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-card"
          style={{
            width: `${pill.width}px`,
            transform: `translateX(${pill.left}px)`,
            transition: pill.animated
              ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'none',
          }}
        />
      )}
      {children}
    </TabsPrimitive.List>
  )
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'relative z-10 inline-flex h-full items-center justify-center whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors duration-200 cursor-pointer data-[state=active]:text-foreground',
        className,
      )}
      {...props}
    />
  )
}

export const TabsContent = TabsPrimitive.Content

/* ---------------- Select (Radix, Soft Flat, empty-string safe) ---------------- */
const EMPTY_SENTINEL = '__RADIX_EMPTY__'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
  title?: string
}

export function FlatSelect({
  value,
  onValueChange,
  options,
  placeholder,
  emptyText,
  disabled,
  className,
}: {
  value: string
  onValueChange: (val: string) => void
  options: SelectOption[]
  placeholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
}) {
  const hasEmptyOption = options.some((o) => o.value === '')
  const encode = (v: string) => (v === '' && hasEmptyOption ? EMPTY_SENTINEL : v)
  const decode = (v: string) => (v === EMPTY_SENTINEL ? '' : v)
  const rootValue = value === '' && !hasEmptyOption ? undefined : encode(value)

  return (
    <SelectPrimitive.Root
      value={rootValue}
      onValueChange={(v) => onValueChange(decode(v))}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        className={cn(
          'inline-flex h-8.5 w-[224px] items-center justify-between gap-2 rounded-lg border border-border bg-muted/70 px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-secondary focus:outline-none focus:border-input disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
          className,
        )}
      >
        <span className="truncate">
          <SelectPrimitive.Value placeholder={placeholder ?? t('请选择')} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-input bg-popover p-1 text-popover-foreground"
        >
          <SelectPrimitive.Viewport>
            {options.length === 0 ? (
              <div className="px-3 py-2 text-center text-[12px] text-muted-foreground">
                {emptyText ?? t('暂无可选项')}
              </div>
            ) : (
              options.map((opt) => (
                <SelectPrimitive.Item
                  key={opt.value || EMPTY_SENTINEL}
                  value={encode(opt.value)}
                  disabled={opt.disabled}
                  title={opt.title}
                  className="relative flex cursor-pointer select-none items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[13px] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[highlighted]:bg-secondary data-[state=checked]:font-medium"
                >
                  <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5 text-foreground" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))
            )}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}

/* ---------------- HelpTip (Radix Popover, Flat) ---------------- */
export function HelpTip({
  children,
  label,
}: {
  children: React.ReactNode
  label?: string
}) {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full border border-input text-[11px] font-semibold text-muted-foreground hover:border-foreground hover:text-foreground cursor-pointer align-middle"
          aria-label={label ?? t('查看说明')}
        >
          ?
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          sideOffset={6}
          align="start"
          className="z-50 w-72 space-y-1.5 rounded-lg border border-input bg-popover p-3.5 text-[12px] leading-relaxed text-muted-foreground"
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

/* ---------------- Kbd ---------------- */
export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-secondary px-2 font-mono text-[12px] font-medium text-foreground">
      {children}
    </kbd>
  )
}

/* ---------------- Purge-style Clean List Row ---------------- */
export function SettingRow({
  icon,
  title,
  meta,
  help,
  children,
}: {
  icon?: React.ReactNode
  title: string
  meta?: string
  help?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-[54px] items-center justify-between gap-4 border-b border-border px-5 py-3 last:border-b-0">
      <div className="flex items-center gap-3.5 min-w-0">
        {icon ? (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
            {icon}
          </div>
        ) : null}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[14px] font-medium text-foreground">
            <span className="truncate">{title}</span>
            {help ? <HelpTip>{help}</HelpTip> : null}
          </div>
          {meta ? <div className="mt-0.5 text-[12px] text-muted-foreground">{meta}</div> : null}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
