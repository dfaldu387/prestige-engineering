export function FullPageSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-[calc(100vh-var(--bar))] items-center justify-center bg-background" role="status">
      <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
        <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" aria-hidden="true" />
        {label}…
      </div>
    </div>
  );
}
