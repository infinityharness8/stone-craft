import * as THREE from 'three';
import { NOISE_GLSL } from './pattern-glsl';

/**
 * Surfaces for the things you hold.
 *
 * Weapons and tools are drawn with an unlit material on purpose: they sit a
 * few centimetres from the camera and have to stay readable in a pitch-black
 * cave, so they do not take light from the world the way terrain and bodies
 * do. That is also why they were the only things in the game with no texture
 * at all — the surface work all went into the terrain shader, and none of it
 * reached a material that never runs it.
 *
 * Rather than move tools onto the lit shader and lose the readability, this
 * patches the unlit one. `onBeforeCompile` lets a stock material keep
 * everything it already does and adds the pattern on top, so a gun is still
 * flat-lit and still legible in the dark — it just has milled metal, a grip
 * you can see the checkering on, and energy parts that move.
 *
 * The pattern is generated from object-space position, so it stays put on the
 * weapon as the weapon swings.
 */

/** What a piece of a tool is made of. */
export enum ToolSurface {
  /** Left exactly as it was. */
  Plain = 0,
  /** Milled chassis: brushed along its length, with panel seams. */
  Alloy = 1,
  /** A moulded grip, checkered so it reads as something meant to be held. */
  Grip = 2,
  /** Energy: cells, coils, anything that should look powered rather than painted. */
  Energy = 3,
  /** Worn metal: darker, pitted, scratched — for the heavy end of a hammer. */
  Worn = 4,
  /**
   * Lightning crawling over a surface.
   *
   * For the storm hammer's head, and drawn on a shell around it rather than on
   * the metal itself, so the arcs sit *over* the shape the way they do around a
   * charged object rather than looking like a pattern painted on one.
   */
  Storm = 5,
  /**
   * Cut crystal: flat facets with lit seams between them.
   *
   * For the Flux Lance's housing. The difference between crystal and any other
   * dark material is that crystal is *faceted* — it is made of flats meeting at
   * edges, and light collects along those edges rather than across the faces.
   * So the faces are given their own flat tones and the seams between them are
   * where the brightness goes, with a slow sweep travelling through the stone
   * so it glints as the weapon turns instead of being a static pattern.
   */
  Crystal = 6,
}

/*
 * Every patched material shares one clock.
 *
 * Energy parts pulse, and two tools whose glow beat against each other would
 * look like a rendering fault rather than a design.
 */
const clock = { value: 0 };

/** Advance the shimmer on powered parts. Call once a frame. */
export function setToolTime(t: number): void {
  clock.value = t;
}

/**
 * Give a material a surface.
 *
 * Mutates and returns it, so it can be wrapped around a constructor call at
 * the point the material is made.
 */
export function withToolSurface<T extends THREE.Material>(mat: T, surface: ToolSurface): T {
  if (surface === ToolSurface.Plain) return mat;

  /*
   * Recorded on the material as well as compiled into it.
   *
   * The surface only otherwise exists inside `onBeforeCompile`, which never
   * runs without a GL context — so which surface a part wears is invisible to
   * anything that is not a running renderer, and "the launcher has lit panels
   * on it" is a claim nothing off-screen could check. One assignment makes it
   * answerable.
   */
  mat.userData.toolSurface = surface;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uToolTime = clock;
    shader.uniforms.uToolSurface = { value: surface };

    /*
     * The vertex stage only has to hand the object-space position across.
     * `#include <common>` is present in every stock three shader and is the
     * one anchor guaranteed to exist in both stages.
     */
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vToolPos;\nvarying vec3 vToolNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vToolPos = position;\n  vToolNrm = normal;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vToolPos;
varying vec3 vToolNrm;
uniform float uToolTime;
uniform float uToolSurface;
${NOISE_GLSL}`,
      )
      /*
       * Applied at the very end, to whatever colour the stock material worked
       * out. Multiplying the finished result means none of the material's own
       * behaviour — vertex colours, tone mapping, the lot — has to be
       * understood or reimplemented here.
       */
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
  {
    vec2 tuv = faceUV(vToolPos, normalize(vToolNrm));
    float d = 1.0;
    if (uToolSurface < 1.5) {
      // Alloy: brushed the long way, with seams across it and a soft
      // highlight down the middle so a barrel reads as round.
      d = 0.86 + vnoise(vec2(tuv.x * 180.0, tuv.y * 8.0)) * 0.22;
      float seam = abs(fract(tuv.y * 7.0) - 0.5);
      d -= (1.0 - smoothstep(0.0, 0.04, seam)) * 0.28;
      d += (1.0 - smoothstep(0.0, 0.35, abs(fract(tuv.x * 2.0) - 0.5))) * 0.10;
    } else if (uToolSurface < 2.5) {
      // Grip: a diamond checker, the one pattern that reads instantly as
      // something built to be held.
      vec2 g = fract(vec2(tuv.x + tuv.y, tuv.x - tuv.y) * 26.0) - 0.5;
      float diamond = 1.0 - smoothstep(0.12, 0.32, max(abs(g.x), abs(g.y)));
      d = 0.74 + diamond * 0.42 + vnoise(tuv * 90.0) * 0.10;
    } else if (uToolSurface < 3.5) {
      /*
       * Energy: light moving under a surface.
       *
       * Banded and scrolling rather than merely bright. A static glow reads
       * as paint; something travelling along the part reads as charge.
       */
      float band = sin(tuv.y * 22.0 - uToolTime * 3.4 + fbm(tuv * 5.0) * 5.0);
      d = 0.80 + pow(max(0.0, band), 3.0) * 0.85;
      d += fbm(tuv * 8.0 + uToolTime * 0.25) * 0.30;
    } else if (uToolSurface < 4.5) {
      // Worn: pitted and scratched, for anything that gets swung into rock.
      d = 0.80 + fbm(tuv * 22.0) * 0.34;
      d -= smoothstep(0.66, 0.82, vnoise(tuv * 40.0)) * 0.26;
      float scratch = abs(fbm(vec2(tuv.x * 4.0, tuv.y * 60.0)) - 0.5);
      d += (1.0 - smoothstep(0.0, 0.06, scratch)) * 0.20;
    } else if (uToolSurface < 5.5) {
      /*
       * Storm: arcs crawling over the head.
       *
       * Ridged noise — the distance to the zero crossing of an fbm — gives
       * lines that wander and fork instead of the parallel scratches a plain
       * threshold produces, which is the same trick the drake's wing veins
       * use. Two octaves of it, drifting in different directions at different
       * speeds, so the pattern never repeats and never slides as a sheet.
       */
      float t = uToolTime;
      float trunk = abs(fbm(tuv * 2.6 + vec2(t * 0.55, -t * 0.31)) - 0.5);
      float web = abs(fbm(tuv * 6.2 + vec2(-t * 0.87, t * 0.49)) - 0.5);
      float arc = (1.0 - smoothstep(0.0, 0.030, trunk))
                + (1.0 - smoothstep(0.0, 0.018, web)) * 0.75;
      arc = clamp(arc, 0.0, 1.0);
      /*
       * And it stutters.
       *
       * A discharge does not glide — it re-strikes several times a second, and
       * that flicker is most of what separates lightning from a glowing line.
       * Keyed to the filament as well as to the clock, so different arcs are
       * bright at different moments rather than the whole cage blinking.
       */
      float flicker = 0.5 + 0.5 * sin(t * 26.0 + trunk * 70.0);
      d = arc * (1.1 + flicker * 1.9);
      // Between the arcs it is nothing at all: this is drawn on a transparent
      // shell, and a dim wash over the whole head would just be fog.
      if (d < 0.06) discard;
    } else {
      /*
       * Crystal: flats meeting at edges, and the light along the edges.
       *
       * The cells are sheared before they are cut, because a square grid reads
       * as tiling however it is shaded — crystal does not grow in squares. Each
       * cell takes one flat tone, so there is no gradient anywhere across a
       * face, which is the whole of what makes something look cut rather than
       * moulded.
       */
      vec2 sheared = vec2(tuv.x + tuv.y * 0.42, tuv.y - tuv.x * 0.19) * 8.5;
      vec2 id = floor(sheared);
      vec2 f = fract(sheared) - 0.5;
      float facet = 0.30 + hash21(id * 1.7) * 0.55;

      // The seams: thin, and far brighter than any face. This is the lattice.
      float gap = min(abs(f.x), abs(f.y));
      float edge = 1.0 - smoothstep(0.0, 0.06, gap);

      /*
       * And a glint travelling through the stone, per facet rather than
       * smoothly across it: a highlight that slides over a surface belongs on
       * something polished and round, and this is neither.
       */
      float shine = sin((tuv.x * 1.7 + tuv.y) * 2.4 - uToolTime * 1.25 + hash21(id) * 1.6);
      facet += max(0.0, shine) * 0.45 * hash21(id + 3.7);

      d = facet * 0.85 + edge * 2.4;
    }
    gl_FragColor.rgb *= clamp(d, 0.0, 1.9);
  }`,
      );
  };
  // Three caches compiled programs by this key; without a distinct one per
  // surface every patched material would be handed the first one's program.
  mat.customProgramCacheKey = () => `tool-surface-${surface}`;
  return mat;
}
