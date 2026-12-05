import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useApp } from './context';
import { discoveryMinimum, normalizeDiscoveryQuery, type DiscoveryFilters, type DiscoveryPage } from './player-discovery';

export function usePlayerDiscovery(query: string, filters: DiscoveryFilters, enabled: boolean, allowSuggestions: boolean, refreshVersion = 0) {
  const { store, state } = useApp();
  const safety = useSyncExternalStore(store.subscribeToSafety, store.safetyVersion);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; page?: DiscoveryPage; error?: string; loadingMore?: boolean }>();
  const generation = useRef(0);
  const trimmed = query.trim();
  const suggestions = allowSuggestions && !trimmed && !Object.values(filters).some((value) => value?.trim());
  const valid = enabled && Boolean(state.profile?.id) && (suggestions || normalizeDiscoveryQuery(trimmed).term.length >= discoveryMinimum);
  const scope = JSON.stringify([state.profile?.id, trimmed, filters, suggestions, safety, attempt, refreshVersion]);
  const visible = valid && result?.key === scope ? result : undefined;

  useEffect(() => {
    const request = ++generation.current;
    if (!valid) return;
    const timeout = setTimeout(() => {
      const [, text, selected, showSuggestions] = JSON.parse(scope) as [string, string, DiscoveryFilters, boolean];
      void store.discoverPlayers({ query: text, filters: selected, suggestions: showSuggestions }).then((page) => {
        if (request === generation.current) setResult({ key: scope, page });
      }).catch((error: unknown) => {
        if (request === generation.current) setResult({ key: scope, error: error instanceof Error ? error.message : 'Player search is unavailable.' });
      });
    }, suggestions ? 0 : 300);
    return () => { generation.current += 1; clearTimeout(timeout); };
  }, [scope, store, suggestions, valid]);

  async function loadMore() {
    const previous = visible?.page;
    if (!previous || previous.nextPage === null || visible?.loadingMore) return;
    const request = ++generation.current;
    setResult({ key: scope, page: previous, loadingMore: true });
    try {
      const next = await store.discoverPlayers({ query: trimmed, filters, suggestions, page: previous.nextPage });
      if (request !== generation.current) return;
      const players = new Map(previous.players.map((player) => [player.id, player]));
      next.players.forEach((player) => players.set(player.id, player));
      setResult({ key: scope, page: { players: [...players.values()], nextPage: next.nextPage } });
    } catch (error) {
      if (request === generation.current) setResult({ key: scope, page: previous,
        error: error instanceof Error ? error.message : 'Could not load more players.' });
    }
  }

  return {
    players: visible?.page?.players ?? [], error: visible?.error,
    loading: valid && !visible, loadingMore: Boolean(visible?.loadingMore),
    hasMore: visible?.page?.nextPage != null,
    valid, suggestions, loadMore, refresh: () => setAttempt((next) => next + 1),
  };
}
