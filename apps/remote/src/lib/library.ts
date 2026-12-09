/**
 * Spotify library over the PC link: request ids, an 8 second timeout, a small cache
 * (stale-while-revalidate, so tabs open instantly) and the library navigation helpers.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibRequest, LibResult } from '@lyricverse/shared';
import { dropLibWaiter, getState, link, registerLibWaiter, setState, type LibNav, type LibPage, type LibSection } from './store';
import { demoLibrary } from './demo';

const TIMEOUT_MS = 8000;
const FRESH_MS = 60_000;
let ridN = 0;

export class LibError extends Error {}

export function libRequest(req: LibRequest): Promise<LibResult> {
  if (getState().demo) return demoLibrary(req);
  if (!link.connected) return Promise.reject(new LibError('disconnected'));
  const rid = `r${++ridN}-${Date.now().toString(36)}`;
  return new Promise<LibResult>((ok, fail) => {
    const timer = setTimeout(() => {
      dropLibWaiter(rid);
      fail(new LibError('timeout'));
    }, TIMEOUT_MS);
    registerLibWaiter(rid, { ok, fail, timer });
    link.send({ t: 'lib', rid, req });
  });
}

export function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (m === 'timeout') return 'Your PC took too long to answer.';
  if (m === 'disconnected') return 'Lost the connection to your PC.';
  if (/premium/i.test(m)) return 'This needs Spotify Premium.';
  return m || 'Something went wrong.';
}

/* ---------------- cache ---------------- */
const cache = new Map<string, { result: LibResult; at: number }>();
const keyOf = (req: LibRequest) => JSON.stringify(req);
export function clearLibCache(): void {
  cache.clear();
}

export interface Paged {
  result: LibResult | null;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  retry(): void;
  more(): void;
}

/** Load a library page with paging through `next`. `req` is rebuilt with an offset for later pages. */
export function useLibrary(req: LibRequest | null): Paged {
  const key = req ? keyOf(req) : '';
  const hit = req ? cache.get(key) : undefined;
  const [result, setResult] = useState<LibResult | null>(hit?.result ?? null);
  const [loading, setLoading] = useState(!!req && !hit);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const live = useRef(key);
  live.current = key;
  const resRef = useRef(result);
  resRef.current = result;

  useEffect(() => {
    if (!req) return;
    const c = cache.get(key);
    setError(null);
    setResult(c?.result ?? null);
    if (c && Date.now() - c.at < FRESH_MS && nonce === 0) {
      setLoading(false);
      return;
    }
    setLoading(!c);
    let alive = true;
    libRequest(req)
      .then((r) => {
        if (!alive) return;
        cache.set(key, { result: r, at: Date.now() });
        setResult(r);
      })
      .catch((e) => {
        if (alive && !c) setError(errorText(e));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);

  const more = useCallback(() => {
    const cur = resRef.current;
    if (!req || !cur || cur.next == null || loadingMore) return;
    if (req.kind !== 'playlists' && req.kind !== 'playlist' && req.kind !== 'liked') return;
    const k = key;
    setLoadingMore(true);
    libRequest({ ...req, offset: cur.next } as LibRequest)
      .then((r) => {
        if (live.current !== k) return;
        const seen = new Set(cur.items.map((i) => i.uri));
        const merged: LibResult = { ...cur, items: [...cur.items, ...r.items.filter((i) => !seen.has(i.uri))], next: r.next };
        cache.set(k, { result: merged, at: Date.now() });
        setResult(merged);
      })
      .catch(() => undefined)
      .finally(() => setLoadingMore(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loadingMore]);

  const retry = useCallback(() => {
    cache.delete(key);
    setNonce((n) => n + 1);
  }, [key]);

  return { result, loading, loadingMore, error, retry, more };
}

/** Drop the cached queue so the next look is fresh (after adding to it). */
export function invalidate(kind: LibRequest['kind']): void {
  for (const k of [...cache.keys()]) if (k.includes(`"kind":"${kind}"`)) cache.delete(k);
}

/* ---------------- navigation ---------------- */
function nav(p: Partial<LibNav>): void {
  setState((s) => ({ lib: { ...s.lib, ...p } }));
}
export function openSection(section: LibSection): void {
  nav({ section, stack: [] });
}
export function pushPage(page: LibPage): void {
  nav({ stack: [...getState().lib.stack, page] });
}
/** Returns false when there was nothing to pop. */
export function popPage(): boolean {
  const st = getState().lib.stack;
  if (!st.length) return false;
  nav({ stack: st.slice(0, -1) });
  return true;
}
export function setQuery(q: string): void {
  nav({ q, section: 'search', stack: [] });
}
