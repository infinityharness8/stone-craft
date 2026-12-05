import { Block } from '../world/blocks';

/**
 * Who owns what, for the things where it matters.
 *
 * Only emitters and the fields they throw. Everything else in the world is
 * common ground — you can mine anyone's wall — but a door that everybody can
 * walk through is not a door, so these few blocks remember who raised them.
 *
 * Sparse on purpose. A doorway is a handful of blocks in a world of millions,
 * and a per-block owner array would cost the whole chunk to answer a question
 * about six of them.
 *
 * The identity itself is never taken from the client. Over HTTP the API stamps
 * the session's user on every edit it writes; over the socket the relay
 * attributes what it forwards to the connection it came from. A client can say
 * *that* something was built, never *who* built it — which is the only reason
 * this can be a lock rather than a suggestion.
 */

/** Blocks whose ownership is tracked. */
const OWNED = new Set<number>([Block.FieldEmitter, Block.PlasmaField]);

export const isOwnable = (id: number): boolean => OWNED.has(id);

export class Claims {
  private readonly owners = new Map<string, string>();
  /** Who this session is. Set once identity is known. */
  private me = 'local';

  setSelf(id: string): void {
    this.me = id;
  }

  get self(): string {
    return this.me;
  }

  private static key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  /**
   * Record who owns a block, or forget it.
   *
   * Called for every edit that arrives, from any source. Blocks that are not
   * ownable drop straight out, which is also what clears a claim when a
   * doorway is dismantled and the cell becomes air.
   */
  record(x: number, y: number, z: number, id: number, owner: string | null): void {
    const key = Claims.key(x, y, z);
    if (!OWNED.has(id) || !owner) {
      this.owners.delete(key);
      return;
    }
    this.owners.set(key, owner);
  }

  ownerOf(x: number, y: number, z: number): string | null {
    return this.owners.get(Claims.key(x, y, z)) ?? null;
  }

  /**
   * May this session walk through the field here?
   *
   * Unclaimed fields let everyone through. That is deliberate: a field with no
   * recorded owner is one built before ownership existed, or one whose claim
   * failed to arrive, and locking people out of their own doors because a
   * record went missing is a far worse failure than a door standing open.
   */
  mine(x: number, y: number, z: number): boolean {
    const owner = this.owners.get(Claims.key(x, y, z));
    return owner === undefined || owner === this.me;
  }

  get size(): number {
    return this.owners.size;
  }

  clear(): void {
    this.owners.clear();
  }
}
