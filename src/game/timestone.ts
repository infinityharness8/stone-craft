import { realmFetch } from '../net/realm-header';
import { call } from './gov';

/**
 * What the Time Stone can reach, and what it has been asked to open.
 *
 * The client half of the Realm boundary. Everything here describes *other
 * worlds* — the days that can be returned to, the minds that can be assigned,
 * and the branches already standing — so nothing in it touches the world the
 * player is currently in.
 */

export interface Agent {
  scope: string;
  name: string;
  kind: 'officer' | 'inhabitant';
}

export interface Branch {
  id: string;
  label: string | null;
  checkpoint: string | null;
  status: string;
  minds: Record<string, string>;
  note: string | null;
  at: string;
}

export interface Stone {
  /** Days with a backup, oldest first. The floor of the slider. */
  days: string[];
  since: string | null;
  models: string[];
  roster: Agent[];
  branches: Branch[];
  runs: Array<{
    id: string; label: string | null; mode: string; turns: number;
    at: string; live: string[]; drifted: string[]; done: boolean;
  }>;
}

export async function readStone(): Promise<Stone | null> {
  return call<Stone>('/api/gov/timestone');
}

/** Fork a world from a day, with minds assigned. */
export async function openBranch(
  checkpoint: string,
  minds: Record<string, string>,
  label?: string,
): Promise<{ id?: string; error?: string }> {
  const res = await realmFetch('/api/gov/timestone', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ checkpoint, minds, label }),
  });
  return (await res.json().catch(() => ({ error: 'The stone did not answer.' }))) as
    { id?: string; error?: string };
}

/** Let a world go, and give the disk back. */
export async function closeBranch(id: string): Promise<boolean> {
  const res = await realmFetch('/api/gov/timestone', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ do: 'close', id }),
  });
  return res.ok;
}
