import type { ReactNode } from 'react';
import { ClipboardCheck, ShieldCheck, Workflow } from 'lucide-react';
import { cn } from '../../lib/utils';

const HIGHLIGHTS = [
  {
    icon: Workflow,
    title: 'One flow, order to dispatch',
    text: 'Buyer orders, job cards, jobwork and dispatch are linked, so nothing is typed twice.',
  },
  {
    icon: ClipboardCheck,
    title: 'Inspection at every stage',
    text: 'Receiving, cutting, setup, pipe and final reports check each reading against its limits.',
  },
  {
    icon: ShieldCheck,
    title: 'Everyone sees their own work',
    text: 'Office, production, quality and HR each sign in to the pages they need.',
  },
];

/** The company logo as supplied. It is drawn for white, so always place it on a white surface. */
export function BrandLogo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return compact ? (
    <img src="/abvigor-mark.png" alt="AB Vigor Precision LLP" className={cn('h-[18px] w-auto', className)} />
  ) : (
    <img
      src="/abvigor-logo.png"
      alt="AB Vigor Precision LLP"
      width={720}
      height={188}
      className={cn('h-8 w-auto', className)}
    />
  );
}

/** Shell for sign-in, forgot-password and reset-password. The brand panel is shown on desktop only. */
export function AuthLayout({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[calc(100vh-var(--bar))] flex-col bg-background">
      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="hidden flex-col justify-center bg-[#262626] p-12 text-white lg:flex lg:w-1/2 xl:p-16">
          <div className="max-w-md">
            <h2 className="text-3xl font-semibold leading-snug">Precision components manufacturer & global supplier</h2>
            <ul className="mt-8 space-y-5">
              {HIGHLIGHTS.map(({ icon: Icon, title: t, text }) => (
                <li key={t} className="flex items-start gap-3">
                  <Icon className="mt-0.5 size-5 shrink-0 text-[#FF6B75]" aria-hidden="true" />
                  <div>
                    <p className="text-base font-semibold">{t}</p>
                    <p className="text-sm text-neutral-300">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <main className="flex flex-1 items-start justify-center px-4 py-8 sm:px-6 lg:items-center">
          <div className="w-full max-w-sm">
            <BrandLogo className="mx-auto mb-6 h-14 dark:rounded-md dark:bg-white dark:p-2" />
            <div className="rounded-lg border border-border bg-card p-6 shadow-panel">
              <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
              {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
              <div className="mt-5">{children}</div>
            </div>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Restricted to authorised AB Vigor Precision LLP personnel.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
