import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useApp } from './context';
import { isMember } from './groups';
import { isSyncUnavailable, SyncError } from './sync-client';
import type { Group } from './types';

export type GroupLoadIssue = 'offline' | 'private' | 'missing' | 'failed';

type GroupRead = {
  key: string;
  preview?: Group;
  issue?: GroupLoadIssue;
  retrying?: boolean;
};

function loadIssue(error: unknown): GroupLoadIssue {
  if (isSyncUnavailable(error)) return 'offline';
  if (error instanceof SyncError && error.status === 403) return 'private';
  if (error instanceof SyncError && error.status === 404) return 'missing';
  return 'failed';
}

export function useGroupView(id: string) {
  const { store, state } = useApp();
  const viewerId = state.profile?.id;
  const key = viewerId && id ? `${viewerId}/${id}` : null;
  const [read, setRead] = useState<GroupRead | null>(null);
  const retryAction = useRef<(() => void) | null>(null);
  const current = read?.key === key ? read : null;
  const issue = current?.issue;
  const group = key && issue !== 'private' && issue !== 'missing'
    ? state.groups.find((item) => item.id === id) ?? current?.preview
    : undefined;

  useFocusEffect(useCallback(() => {
    if (!key || !viewerId) return undefined;
    let stopped = false;
    let pending: Promise<void> | null = null;

    const load = async () => {
      try {
        const next = await store.openGroup(id);
        if (stopped) return;
        setRead({ key, preview: isMember(next, viewerId) ? undefined : next });
      } catch (error) {
        if (stopped) return;
        const issue = loadIssue(error);
        setRead((previous) => ({
          key,
          issue,
          preview: previous?.key === key && (issue === 'offline' || issue === 'failed') ? previous.preview : undefined,
        }));
      }
    };

    function pull() {
      pending ??= load().finally(() => { pending = null; });
    }

    retryAction.current = () => {
      setRead((previous) => previous?.key === key ? { ...previous, retrying: true } : previous);
      pull();
    };
    pull();
    const timer = setInterval(pull, 4000);
    return () => {
      stopped = true;
      retryAction.current = null;
      clearInterval(timer);
    };
  }, [id, key, store, viewerId]));

  return { group, issue, checked: Boolean(current), retrying: Boolean(current?.retrying), retry: () => retryAction.current?.() };
}
