import { Bell, CheckCheck } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { Button } from '../ui/button';
import { notificationsService } from '../../services/notifications.service';
import { formatRelative } from '../../lib/format';
import { toast } from 'sonner';
import { cn } from '../../lib/utils';

export const NOTIFICATIONS_KEY = ['notifications'] as const;

export function NotificationsDropdown() {
  const queryClient = useQueryClient();
  const { data, isError } = useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: async () => (await notificationsService.list()).data,
    refetchInterval: 60_000,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
  const markOne = useMutation({
    mutationFn: (id: string) => notificationsService.markRead(id),
    onSuccess: invalidate,
  });
  const markAll = useMutation({
    mutationFn: () => notificationsService.markAllRead(),
    onSuccess: () => {
      invalidate();
      toast.success('All notifications marked as read');
    },
    onError: () => toast.error('Could not update notifications'),
  });

  const unread = data?.unreadCount ?? 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          className="relative"
        >
          <Bell aria-hidden="true" />
          {unread > 0 ? (
            <span className="absolute right-1.5 top-1.5 flex size-2.5">
              <span
                className="absolute inline-flex size-full rounded-full bg-primary/60 motion-safe:animate-ping"
                aria-hidden="true"
              />
              <span className="relative inline-flex size-2.5 rounded-full bg-primary" aria-hidden="true" />
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80">
        <div className="flex items-center justify-between px-2.5 py-1.5">
          <DropdownMenuLabel className="p-0">Notifications</DropdownMenuLabel>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => markAll.mutate()}
            disabled={unread === 0 || markAll.isPending}
          >
            <CheckCheck aria-hidden="true" /> Mark all read
          </Button>
        </div>
        <DropdownMenuSeparator />
        {isError ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            Notifications are unavailable right now.
          </p>
        ) : null}
        {!isError && data?.items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">You are all caught up.</p>
        ) : null}
        <div className="max-h-80 overflow-y-auto">
          {data?.items.map((n) => (
            <DropdownMenuItem
              key={n.id}
              onSelect={(e) => {
                e.preventDefault();
                if (!n.readAt) markOne.mutate(n.id);
              }}
              className={cn('items-start', !n.readAt && 'bg-accent/50')}
            >
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm', n.readAt ? 'text-muted-foreground' : 'font-medium text-foreground')}>
                  {n.title}
                </p>
                {n.body ? <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p> : null}
                <p className="mt-1 text-xs text-muted-foreground">{formatRelative(n.createdAt)}</p>
              </div>
              {!n.readAt ? (
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
              ) : null}
            </DropdownMenuItem>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
