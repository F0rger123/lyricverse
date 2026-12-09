/**
 * "Find my PC": asks GET http://<ip>:7531/hello across common home subnets.
 * On the phone this goes through native HTTP (CapacitorHttp) with short connect timeouts;
 * on the web it is fetch + AbortController.
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { DEFAULT_PORT } from '@lyricverse/shared';

export interface FoundPc {
  host: string;
  port: number;
  pcName: string;
  version: string;
}

export const SUBNETS = ['192.168.1', '192.168.0', '192.168.68', '10.0.0', '10.0.1', '172.16.0'];
const TIMEOUT = 600;
const POOL = 96;

async function hello(host: string, port: number): Promise<FoundPc | null> {
  const url = `http://${host}:${port}/hello`;
  try {
    let data: unknown;
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.request({ url, method: 'GET', connectTimeout: TIMEOUT, readTimeout: TIMEOUT, responseType: 'json' });
      if (r.status !== 200) return null;
      data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    } else {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), TIMEOUT);
      try {
        const r = await fetch(url, { signal: ac.signal, cache: 'no-store' });
        if (!r.ok) return null;
        data = await r.json();
      } finally {
        clearTimeout(t);
      }
    }
    const d = data as { app?: string; pcName?: string; version?: string };
    if (d?.app !== 'lyricverse') return null;
    return { host, port, pcName: d.pcName || host, version: d.version || '' };
  } catch {
    return null;
  }
}

/** Scan. Calls onFound as PCs answer and onProgress with 0..1. Abort with the signal. */
export async function findPcs(opts: { onFound(pc: FoundPc): void; onProgress(p: number): void; signal: AbortSignal; extraHosts?: string[] }): Promise<void> {
  const hosts: string[] = [...(opts.extraHosts ?? [])];
  for (const sn of SUBNETS) for (let i = 1; i < 255; i++) hosts.push(`${sn}.${i}`);
  // Typical router-assigned PC addresses first.
  hosts.sort((a, b) => score(a) - score(b));
  let next = 0;
  let done = 0;
  const seen = new Set<string>();
  const worker = async () => {
    while (next < hosts.length && !opts.signal.aborted) {
      const h = hosts[next++];
      const r = await hello(h, DEFAULT_PORT);
      done++;
      if (done % 16 === 0) opts.onProgress(done / hosts.length);
      if (r && !seen.has(h) && !opts.signal.aborted) {
        seen.add(h);
        opts.onFound(r);
      }
    }
  };
  await Promise.all(Array.from({ length: POOL }, worker));
  opts.onProgress(1);
}

function score(h: string): number {
  const parts = h.split('.');
  const sub = parts.slice(0, 3).join('.');
  const last = Number(parts[3]);
  const subRank = SUBNETS.indexOf(sub);
  const near = last >= 2 && last <= 60 ? 0 : last <= 150 ? 1 : 2;
  return near * 1000 + (subRank < 0 ? -1 : subRank) * 300 + last;
}
