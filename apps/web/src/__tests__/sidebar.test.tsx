import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { SidebarProvider, useSidebar } from '../contexts/sidebar-context';

const wrapper = ({ children }: { children: ReactNode }) => <SidebarProvider>{children}</SidebarProvider>;

describe('sidebar collapse preference', () => {
  beforeEach(() => window.localStorage.clear());

  it('starts expanded when nothing is stored', () => {
    const { result } = renderHook(() => useSidebar(), { wrapper });
    expect(result.current.collapsed).toBe(false);
  });

  it('toggles and persists the preference across mounts', () => {
    const first = renderHook(() => useSidebar(), { wrapper });
    act(() => first.result.current.toggleCollapsed());
    expect(first.result.current.collapsed).toBe(true);
    expect(window.localStorage.getItem('abvigor.sidebar.collapsed')).toBe('true');
    first.unmount();

    const second = renderHook(() => useSidebar(), { wrapper });
    expect(second.result.current.collapsed).toBe(true);
  });

  it('the mobile drawer is transient and not persisted', () => {
    const { result } = renderHook(() => useSidebar(), { wrapper });
    act(() => result.current.setMobileOpen(true));
    expect(result.current.mobileOpen).toBe(true);
    expect(window.localStorage.getItem('abvigor.sidebar.collapsed')).toBe('false');
  });

  it('refuses to be used outside its provider', () => {
    const err = (() => {
      try {
        renderHook(() => useSidebar());
        return null;
      } catch (e) {
        return e as Error;
      }
    })();
    expect(err?.message).toMatch(/SidebarProvider/);
  });
});
