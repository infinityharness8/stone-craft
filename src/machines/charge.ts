import { Block } from '../world/blocks';
import { World } from '../world/world';
import { CELL_OUTPUT, MAX_CONDUIT_RANGE, key } from './types';

/**
 * Charge distribution.
 *
 * Deliberately *not* redstone. Redstone carries a signal, not energy, so a
 * redstone-style network would need a second system bolted alongside it to
 * carry actual power. Here the conduit graph carries charge directly, and a
 * Switch is the boolean control layer on top — which is where redstone-style
 * logic can slot in later without either system distorting the other.
 *
 * A network is one connected component of Flux Conduit. Sources (Pyron Cells)
 * and consumers (Rotor Hubs) join a network by touching any conduit in it.
 * Supply is shared out in proportion to demand: an under-supplied motor turns
 * slowly rather than stopping, which keeps a half-built power plant legible
 * instead of silently dead.
 */

const NEIGHBOURS: Array<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

export interface ChargeNetwork {
  /** Conduit positions belonging to this network. */
  conduits: Set<string>;
  sources: number;
  supply: number;
  demand: number;
  /** Fraction of demand that can actually be met, 0..1. */
  satisfaction: number;
  /** True if any Switch on the network is off. */
  cut: boolean;
}

export class ChargeSolver {
  /** Conduit key -> the network it belongs to. */
  private readonly membership = new Map<string, ChargeNetwork>();
  readonly networks: ChargeNetwork[] = [];

  constructor(private readonly world: World) {}

  /**
   * Rebuild every network from the given conduit seeds.
   * Cheap enough to redo whenever a machine block changes: these graphs are
   * small, and the alternative (incremental splice and split on every edit) is
   * a great deal of machinery for a player-scale build.
   */
  rebuild(conduitSeeds: Iterable<[number, number, number]>): void {
    this.membership.clear();
    this.networks.length = 0;

    for (const [sx, sy, sz] of conduitSeeds) {
      const seedKey = key(sx, sy, sz);
      if (this.membership.has(seedKey)) continue;
      if (this.world.getBlock(sx, sy, sz) !== Block.FluxConduit) continue;

      const network: ChargeNetwork = {
        conduits: new Set(),
        sources: 0,
        supply: 0,
        demand: 0,
        satisfaction: 0,
        cut: false,
      };

      // Flood the conduit component, counting sources and switches on its edge.
      const stack: Array<[number, number, number]> = [[sx, sy, sz]];
      network.conduits.add(seedKey);
      this.membership.set(seedKey, network);

      while (stack.length > 0 && network.conduits.size < MAX_CONDUIT_RANGE) {
        const [x, y, z] = stack.pop()!;
        for (const [dx, dy, dz] of NEIGHBOURS) {
          const nx = x + dx, ny = y + dy, nz = z + dz;
          const id = this.world.getBlock(nx, ny, nz);
          const nKey = key(nx, ny, nz);

          if (id === Block.FluxConduit) {
            if (network.conduits.has(nKey)) continue;
            network.conduits.add(nKey);
            this.membership.set(nKey, network);
            stack.push([nx, ny, nz]);
          } else if (id === Block.PyronCell) {
            // Sources attach to the side of the network, not into it.
            if (!network.conduits.has(nKey)) {
              network.conduits.add(nKey);
              this.membership.set(nKey, network);
              network.sources++;
            }
          } else if (id === Block.Switch) {
            if (!network.conduits.has(nKey)) {
              network.conduits.add(nKey);
              this.membership.set(nKey, network);
              // A switch defaults to on; toggling is a right-click action.
              if (this.world.isSwitchOff(nx, ny, nz)) network.cut = true;
            }
          }
        }
      }

      network.supply = network.cut ? 0 : network.sources * CELL_OUTPUT;
      this.networks.push(network);
    }
  }

  /** The network touching this position, if any. */
  networkAt(x: number, y: number, z: number): ChargeNetwork | null {
    for (const [dx, dy, dz] of NEIGHBOURS) {
      const found = this.membership.get(key(x + dx, y + dy, z + dz));
      if (found) return found;
    }
    return this.membership.get(key(x, y, z)) ?? null;
  }

  /** Reset demand before consumers register for this tick. */
  beginDemand(): void {
    for (const n of this.networks) {
      n.demand = 0;
      n.satisfaction = 0;
    }
  }

  /** Work out how much of each network's demand can be met. */
  settle(): void {
    for (const n of this.networks) {
      n.satisfaction = n.demand <= 0
        ? 0
        : Math.min(1, n.supply / n.demand);
    }
  }
}
