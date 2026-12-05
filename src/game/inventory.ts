/**
 * Player inventory: a flat id -> count map.
 *
 * Deliberately not slot-based. Slots would need their own persistence shape and
 * stack-splitting rules, and nothing in the game reads position within the bag
 * — the hotbar picks by item id, and crafting works on totals.
 */
export class Inventory {
  private readonly counts = new Map<number, number>();
  /** Bumped on every change, so the UI can skip rebuilding when nothing moved. */
  version = 0;

  get(id: number): number {
    return this.counts.get(id) ?? 0;
  }

  has(id: number, n = 1): boolean {
    return this.get(id) >= n;
  }

  add(id: number, n = 1): void {
    if (id <= 0 || n <= 0) return;
    this.counts.set(id, this.get(id) + n);
    this.version++;
  }

  /** Removes up to `n`; returns false and changes nothing if short. */
  take(id: number, n = 1): boolean {
    const have = this.get(id);
    if (have < n) return false;
    if (have === n) this.counts.delete(id);
    else this.counts.set(id, have - n);
    this.version++;
    return true;
  }

  /**
   * Set a stack to exactly what the server says it is.
   *
   * The one place the client is *not* the authority on its own inventory.
   *
   * Ordinarily the game owns what you are carrying and `savePlayer` writes the
   * whole snapshot over whatever the database held. That is fine while the
   * client is the only thing that ever changes it — and it is not, any more:
   * the mint takes ore and gives coin on the server, because a client that
   * could say what it had spent could say it had spent nothing.
   *
   * Two authorities over one inventory means whoever writes last wins, and the
   * client writes every ten seconds. So a server-side exchange hands back the
   * counts it produced and they are *set* here rather than added — after which
   * the next snapshot agrees with the database instead of overwriting it.
   */
  set(id: number, n: number): void {
    if (id <= 0) return;
    if (n <= 0) this.counts.delete(id);
    else this.counts.set(id, Math.floor(n));
    this.version++;
  }

  /** Every stack, ordered by id, for UI listing. */
  entries(): Array<[number, number]> {
    return [...this.counts.entries()]
      .filter(([, n]) => n > 0)
      .sort((a, b) => a[0] - b[0]);
  }

  get totalItems(): number {
    let n = 0;
    for (const c of this.counts.values()) n += c;
    return n;
  }

  toJSON(): Record<number, number> {
    const out: Record<number, number> = {};
    for (const [id, n] of this.counts) if (n > 0) out[id] = n;
    return out;
  }

  load(data: Record<string | number, number> | null | undefined): void {
    this.counts.clear();
    if (data) {
      for (const [k, v] of Object.entries(data)) {
        const id = Number(k);
        const n = Number(v);
        if (Number.isInteger(id) && id > 0 && Number.isFinite(n) && n > 0) {
          this.counts.set(id, Math.floor(n));
        }
      }
    }
    this.version++;
  }
}
