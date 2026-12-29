import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, addMonths, formatDay, shopToday } from '../../lib/format';
import { cn } from '../../lib/utils';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Days since Monday. */
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
const firstOf = (day: string) => `${day.slice(0, 7)}-01`;
const isDay = (value: string | undefined) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const arrow = `inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 ${focusRing}`;

interface CalendarProps {
  value: string;
  min?: string;
  max?: string;
  canClear: boolean;
  /** For a field that holds a month: the twelve months are the choices. */
  wholeMonth: boolean;
  onPick: (day: string) => void;
}

function Calendar({ value, min, max, canClear, wholeMonth, onPick }: CalendarProps) {
  const today = shopToday();
  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);
  const clamp = (day: string) => (min && day < min ? min : max && day > max ? max : day);
  /** The day the keyboard is on. It also decides which month is shown. */
  const [cursor, setCursor] = useState(() => clamp(value || today));
  const [choosingMonth, setChoosingMonth] = useState(wholeMonth);
  const grid = useRef<HTMLDivElement>(null);
  const followCursor = useRef(true);

  useEffect(() => {
    if (!choosingMonth && followCursor.current) {
      grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    }
    // The months are ordinary buttons; the chosen one is where Tab starts.
    if (wholeMonth && followCursor.current) {
      (
        grid.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? grid.current?.querySelector('button')
      )?.focus({ preventScroll: true });
    }
    followCursor.current = false;
  }, [cursor, choosingMonth, wholeMonth]);

  const move = (day: string) => {
    followCursor.current = true;
    setCursor(clamp(day));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const to: Record<string, () => string> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      Home: () => addDays(cursor, -weekday(cursor)),
      End: () => addDays(cursor, 6 - weekday(cursor)),
      PageUp: () => addMonths(cursor, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(cursor, e.shiftKey ? 12 : 1),
    };
    const next = to[e.key];
    if (!next) return;
    e.preventDefault();
    move(next());
  };

  const month = firstOf(cursor);
  const start = addDays(month, -weekday(month));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const year = Number(cursor.slice(0, 4));
  const step = choosingMonth ? 12 : 1;
  const unit = choosingMonth ? 'year' : 'month';
  const before = addDays(choosingMonth ? `${year}-01-01` : month, -1);
  const after = choosingMonth ? `${year + 1}-01-01` : addMonths(month, 1);

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            followCursor.current = true;
            setChoosingMonth(!choosingMonth);
          }}
          aria-expanded={wholeMonth ? undefined : choosingMonth}
          disabled={wholeMonth}
          className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-sm font-semibold hover:bg-muted ${focusRing}`}
        >
          <span aria-live="polite">{choosingMonth ? year : `${MONTHS[Number(cursor.slice(5, 7)) - 1]} ${year}`}</span>
          {wholeMonth ? null : (
            <ChevronDown
              className={cn('size-4 text-muted-foreground transition-transform', choosingMonth && 'rotate-180')}
              aria-hidden="true"
            />
          )}
        </button>
        <div className="flex gap-0.5">
          <button
            type="button"
            aria-label={`Previous ${unit}`}
            className={arrow}
            disabled={Boolean(min && before < min)}
            onClick={() => setCursor(clamp(addMonths(cursor, -step)))}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Next ${unit}`}
            className={arrow}
            disabled={Boolean(max && after > max)}
            onClick={() => setCursor(clamp(addMonths(cursor, step)))}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {choosingMonth ? (
        <div ref={grid} className="grid h-[212px] grid-cols-3 gap-1.5">
          {MONTHS.map((name, i) => {
            const first = `${year}-${String(i + 1).padStart(2, '0')}-01`;
            const last = addDays(addMonths(first, 1), -1);
            const selected = first === firstOf(value || '0000-00-00');
            return (
              <button
                key={name}
                type="button"
                disabled={Boolean((max && first > max) || (min && last < min))}
                aria-pressed={selected}
                onClick={() => {
                  if (wholeMonth) return onPick(first);
                  followCursor.current = true;
                  setCursor(clamp(addMonths(cursor, i + 1 - Number(cursor.slice(5, 7)))));
                  setChoosingMonth(false);
                }}
                className={cn(
                  'rounded-md text-sm disabled:pointer-events-none disabled:opacity-35',
                  focusRing,
                  selected ? 'bg-primary font-semibold text-primary-foreground' : 'hover:bg-accent',
                )}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 text-center text-xs font-medium text-muted-foreground" aria-hidden="true">
            {WEEKDAYS.map((d) => (
              <span key={d} className="py-1.5">
                {d}
              </span>
            ))}
          </div>
          <div ref={grid} className="grid grid-cols-7 gap-y-0.5" onKeyDown={onKeyDown}>
            {days.map((day) => {
              const selected = day === value;
              return (
                <button
                  key={day}
                  type="button"
                  tabIndex={day === cursor ? 0 : -1}
                  disabled={!allowed(day)}
                  aria-label={`${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`}
                  aria-pressed={selected}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => onPick(day)}
                  className={cn(
                    'mx-auto flex size-[30px] items-center justify-center rounded-md text-sm tabular-nums disabled:pointer-events-none disabled:opacity-35',
                    focusRing,
                    selected
                      ? 'bg-primary font-semibold text-primary-foreground'
                      : cn(
                          'hover:bg-accent hover:text-accent-foreground',
                          day.slice(0, 7) !== cursor.slice(0, 7) && 'text-muted-foreground/70',
                          day === today && 'font-semibold text-primary ring-1 ring-inset ring-primary/50',
                        ),
                  )}
                >
                  {Number(day.slice(8))}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-sm font-medium">
        <button
          type="button"
          disabled={!allowed(today)}
          onClick={() => onPick(today)}
          title={wholeMonth ? undefined : formatDay(today)}
          className={`rounded-md px-2 py-1 text-primary hover:bg-accent disabled:pointer-events-none disabled:opacity-35 ${focusRing}`}
        >
          {wholeMonth ? 'This month' : 'Today'}
        </button>
        {canClear ? (
          <button
            type="button"
            onClick={() => onPick('')}
            className={`rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground ${focusRing}`}
          >
            Clear
          </button>
        ) : null}
      </div>
    </>
  );
}

const WIDTH = 256;
const HEIGHT = 324;
const GAP = 4;

/**
 * A date (date and time, or month) field with the ERP's own calendar. The field itself stays the browser's, so dates
 * can still be typed and forms work as before; only the browser's calendar is replaced.
 */
export const DateInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function DateInput(
  { className, onClick, onKeyDown, ...props },
  ref,
) {
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  useImperativeHandle(ref, () => input.current!);
  const locked = props.disabled || props.readOnly;

  const close = (focusField = true) => {
    setOpen(false);
    if (focusField) input.current?.focus();
  };

  // The popover's top layer keeps the calendar from being cut off by dialogs and tables, while it stays inside
  // the dialog for the focus trap.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    const box = input.current!.getBoundingClientRect();
    const below = box.bottom + GAP + HEIGHT <= window.innerHeight;
    const top = below ? box.bottom + GAP : box.top - GAP - HEIGHT;
    el.style.top = `${Math.max(GAP, Math.min(top, window.innerHeight - HEIGHT - GAP))}px`;
    el.style.left = `${Math.max(GAP, Math.min(box.left, window.innerWidth - WIDTH - GAP))}px`;
    // Older browsers show it as an ordinary panel.
    if (el.showPopover) el.showPopover();
    else el.removeAttribute('popover');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // The target of a resize is the window, which is not a node.
    const inside = ({ target }: Event) =>
      target instanceof Node && Boolean(panel.current?.contains(target) || button.current?.contains(target));
    // On `window`, ahead of the dialog around the field, which would otherwise close with the calendar.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const onPointer = (e: PointerEvent) => {
      if (inside(e)) return;
      const dialog = input.current?.closest('[role="dialog"]');
      if (dialog && !dialog.contains(e.target as Node)) e.stopPropagation();
      setOpen(false);
    };
    const onFocus = (e: FocusEvent) => {
      if (!inside(e)) setOpen(false);
    };
    const onMove = (e: Event) => {
      if (!inside(e)) setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('focusin', onFocus, true);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('focusin', onFocus, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]);

  const pick = (day: string) => {
    const el = input.current!;
    const time = el.value.slice(11) || new Date().toTimeString().slice(0, 5);
    const next =
      props.type === 'month' ? day.slice(0, 7) : day && props.type === 'datetime-local' ? `${day}T${time}` : day;
    // Set the way typing does it, so that React and the form library notice the change.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    close();
  };
  /** The day in a value of any of the field types; a month counts as its first day. */
  const limit = (v: unknown) => {
    const day = typeof v === 'string' ? (props.type === 'month' ? `${v}-01` : v.slice(0, 10)) : '';
    return isDay(day) ? day : undefined;
  };

  return (
    <div className={cn('relative w-full', className)}>
      <input
        ref={input}
        className="h-8 w-full rounded-md border border-input bg-card py-1 pl-2.5 pr-8 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive [&::-webkit-calendar-picker-indicator]:hidden"
        onClick={(e) => {
          // Firefox opens its own calendar on a click. Phones keep theirs, which suits touch better.
          if (window.matchMedia?.('(pointer: fine)').matches) e.preventDefault();
          onClick?.(e);
        }}
        onKeyDown={(e) => {
          if (!locked && (e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown'))) {
            e.preventDefault();
            setOpen(true);
          }
          onKeyDown?.(e);
        }}
        {...props}
      />
      <button
        ref={button}
        type="button"
        tabIndex={-1}
        disabled={locked}
        aria-label="Open calendar"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className="absolute inset-y-0 right-0 flex w-8 items-center justify-center rounded-r-md text-muted-foreground hover:text-primary disabled:pointer-events-none disabled:opacity-50"
      >
        <CalendarDays className="size-4" aria-hidden="true" />
      </button>
      {open ? (
        <div
          ref={panel}
          id={panelId}
          popover="manual"
          role="group"
          aria-label={props.type === 'month' ? 'Choose a month' : 'Choose a date'}
          style={{ width: WIDTH }}
          className="fixed inset-auto m-0 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-overlay"
        >
          <Calendar
            value={limit(input.current?.value) ?? ''}
            min={limit(props.min)}
            max={limit(props.max)}
            canClear={!props.required}
            wholeMonth={props.type === 'month'}
            onPick={pick}
          />
        </div>
      ) : null}
    </div>
  );
});
