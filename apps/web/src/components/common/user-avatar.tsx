import { cn } from '../../lib/utils';
import { initials } from '../../lib/format';

const sizes = { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-16 text-2xl' } as const;

export function UserAvatar({
  name,
  src,
  size = 'md',
  className,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof sizes;
  className?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={`Profile picture of ${name}`}
        className={cn('shrink-0 rounded-full object-cover ring-1 ring-border', sizes[size], className)}
      />
    );
  }
  return (
    <span
      aria-label={name}
      role="img"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-accent-foreground ring-1 ring-primary/20',
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
