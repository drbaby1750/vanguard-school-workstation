'use client';

import { useEffect, useState } from 'react';
import type { ModuleKey, PermissionKey } from '@/lib/governance';

interface CurrentUserState {
  userId: string;
  userName: string;
  schoolName: string | undefined;
  email: string;
  isSuperAdmin: boolean;
  permissions: PermissionKey[];
  jobTitle: string | null;
  disabledModules: ModuleKey[];
  mustChangePassword: boolean;
  loaded: boolean;
}

export function useCurrentUser(fallbackName = 'Administrator'): CurrentUserState {
  const [state, setState] = useState<CurrentUserState>({
    userId: '',
    userName: fallbackName,
    schoolName: undefined,
    email: '',
    isSuperAdmin: false,
    permissions: [],
    jobTitle: null,
    disabledModules: [],
    mustChangePassword: false,
    loaded: false,
  });

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setState({
          userId: data.user?.userId || '',
          userName: data.user?.name || fallbackName,
          schoolName: data.school?.name || undefined,
          email: data.user?.email || '',
          isSuperAdmin: Boolean(data.user?.isSuperAdmin),
          permissions: Array.isArray(data.user?.permissions)
            ? data.user.permissions
            : [],
          jobTitle: data.user?.jobTitle ?? null,
          disabledModules: Array.isArray(data.disabledModules)
            ? data.disabledModules
            : [],
          mustChangePassword: Boolean(data.user?.mustChangePassword),
          loaded: true,
        });
      })
      .catch(() => {
        if (active) {
          setState((prev) => ({ ...prev, loaded: true }));
        }
      });
    return () => {
      active = false;
    };
  }, [fallbackName]);

  return state;
}
