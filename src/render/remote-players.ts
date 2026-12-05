import * as THREE from 'three';
import { PeerState, lerp, lerpAngle } from '../net/realtime';
import { PlayerModel } from './player-model';

/**
 * The other people in the world.
 *
 * Each peer is drawn with the same `PlayerModel` as your own figure in third
 * person — same proportions, same terrain shader, same lighting. Somebody
 * standing in a cave is lit by what is in that cave, exactly as you would be,
 * because it is not a different kind of object.
 *
 * Models are created and destroyed as peers come and go rather than pooled.
 * Joining is a human-scale event, not a per-frame one, and a pool would be
 * complexity bought for a cost nobody is paying.
 */

/** Peers further than this are not drawn. They are still tracked. */
const DRAW_DISTANCE = 140;

export class RemotePlayers {
  readonly group = new THREE.Group();
  private readonly models = new Map<string, PlayerModel>();
  /**
   * The appearance each mounted body was built from.
   *
   * Changing clothes changes the *parts* — a hood is not a visor — so a body
   * cannot be recoloured in place. Comparing versions is how the renderer
   * knows to rebuild one, and only one, without checking every peer's colours
   * against every mesh on every frame.
   */
  private readonly builtLook = new Map<string, number>();
  private readonly labels = new Map<string, THREE.Sprite>();
  /** Scratch, so drawing a peer never allocates. */
  private readonly at = new THREE.Vector3();

  constructor(private readonly material: THREE.Material) {}

  /**
   * @param peers  the live peer table, keyed by id
   * @param viewer where the local player is, for distance culling
   * @param light  packed sky/block light at a point, so a peer in a cave is
   *               lit by that cave rather than by the sky above yours
   */
  update(
    dt: number,
    peers: Map<string, PeerState>,
    viewer: THREE.Vector3,
    light: (x: number, y: number, z: number) => number,
  ): void {
    // Drop anyone who has gone.
    for (const id of [...this.models.keys()]) {
      if (!peers.has(id)) this.remove(id);
    }

    for (const [id, peer] of peers) {
      if (!peer.placed) continue;

      let model = this.models.get(id);
      const stale = this.builtLook.get(id) !== peer.lookVersion;
      if (model && stale) {
        // They have changed. Take the old body down and build the new one.
        this.group.remove(model.group);
        model.dispose();
        this.models.delete(id);
        model = undefined;
      }
      if (!model) {
        model = peer.avatar && peer.colors
          ? new PlayerModel(this.material, peer.avatar, peer.colors)
          : new PlayerModel(this.material);
        this.models.set(id, model);
        this.builtLook.set(id, peer.lookVersion);
        this.group.add(model.group);
        if (!this.labels.has(id)) {
          const label = makeLabel(peer.name);
          this.labels.set(id, label);
          this.group.add(label);
        }
      }

      const x = lerp(peer.fromX, peer.toX, peer.t);
      const y = lerp(peer.fromY, peer.toY, peer.t);
      const z = lerp(peer.fromZ, peer.toZ, peer.t);
      const yaw = lerpAngle(peer.fromYaw, peer.toYaw, peer.t);

      const far = Math.hypot(x - viewer.x, z - viewer.z) > DRAW_DISTANCE;
      model.group.visible = !far;
      const label = this.labels.get(id);
      if (label) {
        label.visible = !far;
        label.position.set(x, y + 2.15, z);
      }
      if (far) continue;

      /*
       * Gait comes from how fast the interpolation is actually carrying them,
       * not from a reported speed. It is the same number that decides where
       * the figure is drawn, so the legs can never disagree with the motion —
       * which is exactly how a walk cycle ends up sliding.
       */
      const speed = Math.hypot(peer.toX - peer.fromX, peer.toZ - peer.fromZ) * 12;
      this.at.set(x, y, z);
      const packed = light(Math.floor(x), Math.floor(y + 1), Math.floor(z));
      model.update(
        dt, this.at, yaw, peer.pitch, speed, peer.flying,
        ((packed >> 4) & 0xf) / 15, (packed & 0xf) / 15,
      );
    }
  }

  private remove(id: string): void {
    const model = this.models.get(id);
    if (model) {
      this.group.remove(model.group);
      model.dispose?.();
      this.models.delete(id);
    }
    this.builtLook.delete(id);
    const label = this.labels.get(id);
    if (label) {
      this.group.remove(label);
      label.material.map?.dispose();
      label.material.dispose();
      this.labels.delete(id);
    }
  }

  /**
   * Where a peer's hand is, for aiming a beam out of it.
   *
   * @returns false when that peer has no body built yet — they have joined but
   *   no position has arrived, and a beam from the origin of the world is worse
   *   than no beam.
   */
  handPosition(id: string, out: THREE.Vector3): boolean {
    const model = this.models.get(id);
    if (!model) return false;
    model.handPosition(out);
    return true;
  }

  clear(): void {
    for (const id of [...this.models.keys()]) this.remove(id);
  }
}

/**
 * A name tag.
 *
 * A sprite rather than geometry so it always faces the camera without anyone
 * having to rotate it, and drawn without depth testing so a name stays legible
 * when its owner is behind a hill — which is when you most want to know
 * someone is there.
 */
function makeLabel(name: string): THREE.Sprite {
  const pad = 16;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = '600 34px system-ui, sans-serif';
  const width = Math.ceil(ctx.measureText(name).width) + pad * 2;
  canvas.width = Math.max(64, width);
  canvas.height = 64;

  const g = canvas.getContext('2d')!;
  g.font = '600 34px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(6, 10, 16, 0.62)';
  roundRect(g, 0, 8, canvas.width, 48, 12);
  g.fill();
  g.fillStyle = '#dff1ff';
  g.fillText(name, canvas.width / 2, 33);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }),
  );
  sprite.scale.set((canvas.width / 64) * 0.9, 0.9, 1);
  sprite.renderOrder = 999;
  return sprite;
}

function roundRect(
  g: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
