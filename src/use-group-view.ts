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
    const isMine = () => store.getState().groups.some((item) => item.id === id);

    const loaded = (preview?: Group) => setRead((previous) =>
      previous?.key === key && !previous.issue && !previous.retrying && !preview && !previous.preview
        ? previous : { key, preview });

    const failed = (error: unknown) => {
      const issue = loadIssue(error);
      setRead((previous) => ({
        key,
        issue,
        preview: previous?.key === key && (issue === 'offline' || issue === 'failed') ? previous.preview : undefined,
      }));
    };

    const load = async () => {
      try {
        const next = await store.openGroup(id);
        if (!stopped) loaded(isMember(next, viewerId) ? undefined : next);
      } catch (error) {
        if (!stopped) failed(error);
      }
    };

    function pull() {
      pending ??= load().finally(() => { pending = null; });
    }

    retryAction.current = () => {
      setRead((previous) => previous?.key === key ? { ...previous, retrying: true } : previous);
      pull();
    };

    // Groups you belong to stay current through the app-wide refresh. Only previews need their own.
    const unsubscribe = store.subscribeToRefresh((error) => {
      if (stopped || pending) return;
      if (isMine()) {
        if (error) failed(error);
        else loaded();
      } else if (error) {
        failed(error);
      } else {
        pull();
      }
    });
    pull();
    return () => {
      stopped = true;
      retryAction.current = null;
      unsubscribe();
    };
  }, [id, key, store, viewerId]));

  return { group, issue, checked: Boolean(current), retrying: Boolean(current?.retrying), retry: () => retryAction.current?.() };
}
