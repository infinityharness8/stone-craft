import * as THREE from 'three';
import { BODY_GLSL, DRAKE_GLSL, NOISE_GLSL, WYRM_GLSL } from './pattern-glsl';
import { LightingState, MOON_COUNT, SUN_COUNT } from './lighting';

/**
 * Terrain shader.
 *
 * Vertex colours arrive pre-multiplied by baked ambient occlusion, so the
 * fragment stage only has to apply the multi-sun lighting sum, the emissive
 * override for ores and panels, and distance fog.
 */

const VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aEmissive;
attribute float aAlpha;
attribute float aSkyLight;
attribute float aBlockLight;
attribute float aSurface;
attribute float aSway;

uniform float uTime;
uniform float uWind;

varying vec3 vColor;
varying vec3 vNormal;
varying float vEmissive;
varying float vAlpha;
varying float vSky;
varying float vBlock;
varying float vSurf;
varying vec3 vTexPos;
varying vec3 vWorldPos;
varying float vSway;

/*
 * Wind.
 *
 * Two waves at unrelated frequencies travelling across the world, plus a much
 * faster flutter — one wave alone is a metronome, and a field that all leans
 * the same way at the same instant reads as one object breathing rather than
 * as many plants in moving air. The long wave is what a gust looks like from a
 * distance; the flutter is what the plant nearest you is doing.
 *
 * Driven from *world* position, so neighbouring plants are already out of
 * phase without needing a per-plant random anywhere.
 */
vec2 windOffset(vec3 wp, float t) {
  float gust = sin(wp.x * 0.09 + wp.z * 0.13 + t * 0.85)
             + sin(wp.x * 0.21 - wp.z * 0.05 + t * 1.31) * 0.55;
  float flutter = sin(wp.x * 1.7 + wp.z * 2.3 + t * 5.1) * 0.16;
  float amount = gust * 0.42 + flutter;
  // Leant along a fixed heading, so the whole field agrees which way the
  // weather is coming from. A plant that swirls has no wind behind it.
  return vec2(amount * 0.94, amount * 0.34);
}

void main() {
  vColor = aColor;
  vEmissive = aEmissive;
  vAlpha = aAlpha;
  vSky = aSkyLight;
  vBlock = aBlockLight;
  vSurf = aSurface;

  /*
   * The space the surface pattern is generated in.
   *
   * Object space, not world space. Chunk geometry is built with its world
   * coordinates already baked into the vertices and sits at the identity, so
   * for terrain the two are the same thing — but a figure's geometry is local
   * to the figure. Generating from world position would drag the weave of a
   * shirt across it as its owner walked, which is the one thing a texture must
   * never do.
   */
  vTexPos = position;
  vNormal = normal;
  vSway = aSway;

  vec4 world = modelMatrix * vec4(position, 1.0);

  /*
   * Bend the free end, leave the root alone.
   *
   * aSway is zero everywhere except the top pair of a plant quad, so this
   * costs a multiply on every other vertex in the world and nothing else. The
   * displacement is deliberately small — six centimetres of block at full
   * lean — because the eye reads *motion*, not distance, and a plant that
   * swings further than its own width stops looking rooted.
   */
  if (aSway > 0.0) {
    world.xz += windOffset(world.xyz, uTime) * aSway * uWind;
    // Bending shortens: the tip traces an arc, not a horizontal line. Without
    // this a hard gust stretches every plant taller as it leans.
    world.y -= dot(windOffset(world.xyz, uTime), vec2(0.30)) * aSway * uWind * 0.35;
  }

  vWorldPos = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * How many simultaneous contacts a field can show.
 *
 * Fixed because it is a uniform array the shader loops over, and eight is
 * comfortably more than the number of things that touch one sheet at once —
 * past that the oldest is recycled, which is invisible in practice.
 */
export const TOUCH_SLOTS = 8;

const FRAG = /* glsl */ `
precision highp float;

varying vec3 vColor;
varying vec3 vNormal;
varying float vEmissive;
varying float vAlpha;
varying float vSky;
varying float vBlock;
varying float vSurf;
varying vec3 vTexPos;
varying vec3 vWorldPos;
varying float vSway;

uniform vec3  uBlockLightColor;
uniform float uBlockLightGain;
uniform vec3  uSunDir[${SUN_COUNT}];
uniform vec3  uSunColor[${SUN_COUNT}];
uniform vec3  uMoonDir[${MOON_COUNT}];
uniform vec3  uMoonColor[${MOON_COUNT}];
uniform vec3  uAmbient;
uniform vec3  uFogColor;
uniform float uFogDensity;
uniform float uGlowBoost;
uniform float uOpacityScale;
/*
 * Scene control: how far the world is drawn from a point.
 *
 * Negative means no limit, which is ordinary play and costs one comparison.
 * A scene raises it from nothing to the horizon to make the ground appear —
 * which has to be a draw distance rather than block placement, because you
 * cannot lay a hundred and fifty thousand blocks in time with a bar of music,
 * and because the earth appearing should not be an edit anybody can mine.
 */
uniform float uReveal;
uniform float uRevealSoft;
uniform vec3 uRevealAt;
/**
 * The same trick again, for the green things only.
 *
 * "Let the earth sprout vegetation" is the third day, and it happens to an
 * earth that is already there — so it cannot be the ground reveal, which
 * uncovers everything at once. Foliage carries its own surface flag through to
 * the fragment stage already (vSurf == Surface.Foliage), so a second radius
 * that gates only that one surface makes the plants arrive across a landscape
 * that stays put underneath them. Negative means "all of it", as uReveal does.
 */
uniform float uLeaf;
uniform vec3  uHighlight;
uniform vec3  uHighlightPos;
uniform vec3  uLampColor;
uniform float uLampRange;
uniform float uLampIntensity;
/**
 * How sharply the held light falls off. 2 is the old squared curve, 1 is linear.
 *
 * The squared curve was tuned for a helmet lamp lighting a cave wall an arm's
 * length away, and it is wrong for a lamp you carry to see *by*: at two thirds
 * of its range a squared falloff has already given up nine tenths of its light,
 * so raising the range only moves a small bright pool further out. Softening the
 * curve is what turns a pool into a lit area.
 */
uniform float uLampFalloff;

/* ------------------------------------------------------------ the shadow -- */
/**
 * One light casts, and it does it by walking a height field.
 *
 * See render/sun-shadow.ts for why this rather than a shadow map. The short
 * version: a voxel world already knows how tall every column is, so a march
 * toward the light costs a handful of texture reads and no extra pass — and it
 * is stable, which a shadow map over a world this deep is not.
 */
uniform sampler2D uShadowMap;
/** World x,z of the corner of the field, and how many blocks it spans. */
uniform vec2  uShadowOrigin;
uniform float uShadowSpan;
/** Direction *toward* the casting light. */
uniform vec3  uShadowDir;
/** 0 turns it off entirely — night with no moon up, or the field not ready. */
uniform float uShadowStrength;
uniform float uTime;
/** 1 at rest; rises while the drake is putting on a display. See drakeSurface. */
uniform float uDrakeFlare;
/** xyz = where the field was touched, w = how much life the mark has left. */
uniform vec4  uTouch[${TOUCH_SLOTS}];


/*
 * Surface detail, generated rather than sampled.
 *
 * There is no texture atlas in this game and no UV attribute to sample one
 * with — but the fragment shader already knows where in the world it is and
 * which way the face points, and that is enough to build a texture from.
 * Projecting the world position onto the plane of the face gives a coordinate
 * that runs continuously across a surface, so a wall of stone is one sheet of
 * grain rather than a grid of identical tiles, and nothing has to be authored
 * or loaded.
 *
 * Everything below returns a multiplier on the block's own colour. Keeping
 * the detail multiplicative means a block's identity still comes from its
 * palette entry — Crust stays Crust — and the pattern only decides which parts
 * of it are lit and which are in their own small shadow.
 */

${NOISE_GLSL}
${BODY_GLSL}
${DRAKE_GLSL}
${WYRM_GLSL}

/**
 * How much of the casting light reaches this point. 1 is full sun, 0 is shade.
 *
 * Marched with a growing stride: near the surface the answer changes over a
 * block or two and wants fine steps, and a hundred blocks away a ridge is a
 * ridge whether it is sampled every two blocks or every ten. Twenty steps at a
 * geometric stride reach far enough for a sunrise shadow and cost a fraction of
 * what twenty uniform ones would.
 */
float sunShadow(vec3 world) {
  if (uShadowStrength <= 0.001) return 1.0;
  // A light at or below the horizon casts nothing usable; the march would run
  // along the ground for ever and shade everything.
  if (uShadowDir.y < 0.035) return 1.0;

  /*
   * Faded out with distance, and skipped entirely past it.
   *
   * A shadow eighty blocks away is a few pixels of contrast on a hillside you
   * are not looking at, and it costs exactly as much as one at your feet. The
   * view distance is nine chunks — a hundred and forty-four blocks — so fading
   * over the last third of that is invisible and removes the march from a large
   * share of the screen.
   */
  float far = distance(cameraPosition.xz, world.xz);
  if (far > 101.0) return 1.0;
  float near = 1.0 - smoothstep(62.0, 101.0, far);

  vec3 p = world + uShadowDir * 1.25;
  float stride = 1.0;
  float shade = 0.0;

  /*
   * Thirteen steps, capped at twelve blocks, reaching a hundred — which is
   * where the distance fade above finishes, so nothing visible is left
   * unmarched and nothing is marched for that cannot be seen.
   *
   * The cap is not a cost measure and must not be relaxed as one. A stride
   * wider than about a dozen blocks steps clean over a trunk or a tower, and
   * the shadow edge then arrives in visible jumps — which is precisely the
   * "blocky, not crisp" this was fixed for. Sixteen was tried while cutting
   * cost and the harness rejected it.
   *
   * The march is the most expensive thing in the frame and its cost is entirely
   * the step count, so every step has to earn its place. Sixteen steps bought
   * eleven more blocks of reach past a fade that had already ended; twenty at an
   * uncapped growth reached two hundred and eighty, which was nearly three times
   * the view distance, paid for on every terrain pixel.
   */
  for (int i = 0; i < 13; i++) {
    p += uShadowDir * stride;
    // Capped, so the far end of the march does not leap forty blocks at a time.
    // A long stride steps clean over a thin tower or a trunk, and it is what
    // makes a shadow edge arrive in visible jumps rather than as a line.
    stride = min(stride * 1.45, 12.0);
    vec2 uv = (p.xz - uShadowOrigin) / uShadowSpan;
    // Off the edge of what is known: assume open sky rather than a wall.
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float h = texture2D(uShadowMap, uv).r * 255.0;
    // A column of zero is unknown ground, not a pit at bedrock.
    if (h < 0.5) continue;
    /*
     * Soft rather than a hard break. Taking the first hit and stopping gives a
     * razor edge that crawls a whole block at a time as the sun moves; letting
     * the occlusion ramp over a block and a half of height gives a penumbra
     * for nothing, and it is the difference between shadows that look drawn
     * and shadows that look cast.
     */
    /*
     * Tighter than it was. The old ramp gave a grazing hit — terrain level with
     * the ray — only three tenths of an occlusion, so edges faded out over
     * nearly two blocks of height and read as haze rather than as a shadow.
     */
    shade = max(shade, smoothstep(p.y - 0.2, p.y + 0.7, h));
    if (shade > 0.995) break;
  }
  return 1.0 - shade * uShadowStrength * near;
}

void main() {
  vec3 N = normalize(vNormal);

  // Sky exposure gates everything that comes from above. A cave face has
  // vSky == 0, so it stays dark at noon; a rooftop has vSky == 1 and goes
  // dark on its own at night as the sun terms fall off.
  float sky = vSky;
  vec3 light = uAmbient * (0.30 + 0.70 * sky);

  // Block light is time-invariant, so an ore vein lights its cave around the
  // clock. Squaring biases the falloff toward the source and keeps the
  // lit pool from looking like a flat disc.
  light += uBlockLightColor * uBlockLightGain * vBlock * vBlock;

  // Headlamp: still wanted, since a bare cave with no ore in it has no light
  // of its own at all.
  if (uLampIntensity > 0.0) {
    vec3 toCam = cameraPosition - vWorldPos;
    float lampDist = length(toCam);
    float atten = pow(clamp(1.0 - lampDist / uLampRange, 0.0, 1.0), uLampFalloff);
    float lambert = max(dot(N, toCam / max(lampDist, 1e-4)), 0.0);
    // A flat term alongside the lambert keeps grazing faces from going black.
    light += uLampColor * uLampIntensity * atten * (lambert * 0.85 + 0.15);
  }
  // Direct light only reaches surfaces the sky can actually see.
  /*
   * The shadow is computed once and applied only to the light that casts it.
   *
   * casts is 1 for whichever body the shadow was marched toward and 0 for the
   * rest — so the other two suns keep lighting the shaded side, which is both
   * correct and the reason a three-sun sky never goes flat black in shadow.
   *
   * Named casts and not cast, which is RESERVED in GLSL ES 1.00 along with
   * sizeof, namespace and using. Declaring one kills the whole shader, and a
   * dead terrain shader is not a dark world — it is an invisible one, because
   * everything drawn through it silently stops being drawn. glslcheck now knows
   * the reserved list; it did not, and parsed this quite happily.
   */
  /*
   * The march is skipped wherever its answer cannot be seen, and that is most
   * of the screen.
   *
   * A face turned away from the light gets no direct light from it at all, so
   * shading it changes nothing — and roughly half of every surface in a voxel
   * world faces away from any given direction. A face the sky cannot reach is
   * in a cave and has no sun on it either. Twenty dependent texture fetches on
   * every terrain pixel was the whole of the lag; these two tests remove them
   * from the majority of pixels before a single one is taken.
   */
  float shadow = 1.0;
  /*
   * The strength test is first, and it is what makes turning shadows off
   * genuinely free rather than merely invisible: with it at zero this is one
   * uniform comparison per pixel and the march is never entered at all.
   */
  if (uShadowStrength > 0.001 && sky > 0.05 && dot(N, uShadowDir) > 0.0) {
    shadow = sunShadow(vWorldPos);
  }

  for (int i = 0; i < ${SUN_COUNT}; i++) {
    // Half-Lambert keeps shadowed faces readable instead of crushing to black.
    float ndl = dot(N, uSunDir[i]);
    float casts = step(0.999, dot(uSunDir[i], uShadowDir));
    float shade = mix(1.0, shadow, casts);
    light += uSunColor[i] * max(ndl, 0.0) * sky * shade;
    light += uSunColor[i] * 0.07 * max(-ndl * 0.5 + 0.5, 0.0) * sky;
  }
  for (int i = 0; i < ${MOON_COUNT}; i++) {
    float casts = step(0.999, dot(uMoonDir[i], uShadowDir));
    light += uMoonColor[i] * max(dot(N, uMoonDir[i]), 0.0) * sky
           * mix(1.0, shadow, casts);
  }


  /*
   * Surface pattern.
   *
   * Applied to the albedo before lighting, so the grain sits *under* the sun
   * and shades with it instead of being painted on top as a flat overlay.
   */
  vec2 uv = faceUV(vTexPos, N);
  vec2 cell = fract(uv);          // where we are within one block face
  float surf = vSurf;
  float detail = 1.0;
  vec3 albedo = vColor;
  // Set only by the field branch; raises opacity where the sheet is struck.
  float fieldMark = 0.0;
  /*
   * Light a surface carries itself, added after the lighting sum.
   *
   * Distinct from vEmissive, which says "ignore the sun" about a whole face
   * and is a vertex attribute -- fixed at build time, and so incapable of
   * pulsing. This is a colour the fragment decides on, every frame.
   */
  vec3 selfGlow = vec3(0.0);

  // A hairline crease along every block boundary. On its own this is most of
  // what stops a wall reading as one poured slab: it gives back the courses
  // and joints that a flat colour throws away.
  vec2 seam = min(cell, 1.0 - cell);
  float joint = smoothstep(0.0, 0.045, min(seam.x, seam.y));

  if (surf < 0.5) {
    // Plain: item models and anything that never set the attribute.
    joint = 1.0;
  } else if (surf < 1.5) {
    // Rock: coarse mottling with a finer grit over it, and pitting.
    detail = 0.80 + fbm(uv * 6.0) * 0.34 + vnoise(uv * 23.0) * 0.12;
    float pit = smoothstep(0.72, 0.86, vnoise(uv * 11.0 + 3.7));
    detail -= pit * 0.16;
  } else if (surf < 2.5) {
    /*
     * Bark on the sides, growth rings on the ends.
     *
     * The side grain runs vertically because that is the way a trunk grows,
     * and it waves because the coordinate feeding it is bent by a slow noise
     * of height — a straight grain looks like corduroy. The rings are drawn
     * from the distance to the centre of the block's own face, so each log
     * section gets its own set closing on its own middle.
     */
    if (abs(N.y) > 0.5) {
      vec2 c = cell - 0.5;
      float r = length(c) * (1.0 + fbm(c * 5.0 + floor(uv)) * 0.25);
      float rings = fract(r * 11.0);
      // Rings darken toward the heart of the log, so the middle is deepest.
      float toward = 1.0 - smoothstep(0.0, 0.5, r);
      detail = 0.72 + rings * 0.42 - toward * 0.22;
      // The pith: a small dark core dead centre.
      detail -= (1.0 - smoothstep(0.0, 0.06, r)) * 0.25;
    } else {
      float wave = fbm(vec2(uv.y * 0.55, 0.0)) * 1.6;
      float grain = vnoise(vec2((uv.x + wave) * 17.0, uv.y * 1.3));
      float split = vnoise(vec2((uv.x + wave) * 5.0, uv.y * 0.7));
      detail = 0.74 + grain * 0.36 + split * 0.16;
    }
  } else if (surf < 3.5) {
    /*
     * Foliage: pierced, so you see through the canopy.
     *
     * The holes are cut with a discard rather than blended, because leaves
     * are in the opaque pass and need no sorting — and since the far side of
     * a canopy is back-facing and culled, a hole in the near face looks
     * straight out at the sky, which is the point.
     *
     * The pattern is deliberately coarse. A fine one punches fly-speck holes
     * that read as dirt on a solid slab; lobed openings the better part of a
     * block across read as gaps between leaves. The threshold keeps about 57%
     * of a face, varying roughly 40-76% from block to block so the canopy has
     * thick and thin patches rather than one uniform screen — see
     * tools/leafdensity.ts, which measures this without a deploy.
     */
    if (vSway > 0.0) {
      /*
       * A standing plant, not a leaf block — and it needs completely different
       * treatment, because the two fail in opposite ways.
       *
       * A canopy is seen from below against the sky and wants holes punched in
       * it. A plant is seen side-on against the ground, where the thing that
       * gives it away is its *silhouette*: two crossed quads with a straight
       * top edge read as pieces of card lying about, however good the shading
       * on them is. So almost all of the work here goes into the outline.
       *
       * vSway does the vertical coordinate for free. It was authored as 0 at
       * the root and 1 at the tip for the wind, and interpolates across the
       * quad — which is exactly the parameter a blade needs, and saves mapping
       * a UV onto a diagonal quad whose normal points mostly upward and would
       * therefore be read as a *top* face by faceUV.
       */

      // Where this column of the quad stops. Ragged, so no two blades in the
      // tuft end level and the top edge is never a line.
      float blade = vnoise(vWorldPos.xz * 6.3);
      float tip = 0.50 + blade * 0.50;
      if (vSway > tip) discard;

      // Gaps between blades, opening up toward the top. Kept out of the lower
      // quarter so the tuft still reads as growing from one root rather than
      // as confetti hanging in the air.
      float split = vnoise(vWorldPos.xz * 19.0 + 4.1);
      if (vSway > 0.28 && split < 0.34) discard;

      /*
       * Per-plant colour, hashed off the cell the plant stands in.
       *
       * The single biggest thing wrong with a field of these is that every one
       * of them is the identical swatch, which no planting in nature is. One
       * noise lookup on the floored position is constant across the whole of
       * one plant and uncorrelated with its neighbours.
       */
      float each = vnoise(floor(vWorldPos.xz) * 1.37);
      albedo *= 0.78 + each * 0.46;
      // A little hue drift as well as brightness: uniformly brighter is still
      // uniform. Warmer at one end of the hash, cooler at the other.
      albedo *= mix(vec3(1.06, 0.98, 0.84), vec3(0.86, 1.02, 0.96), each);

      /*
       * Dark at the root, bright at the tip.
       *
       * Two things at once, and both are why real foliage has depth: the base
       * of a tuft is occluded by its own mass and by the ground it stands on,
       * and the thin tip is lit *through* rather than on — so it is not merely
       * lighter but less saturated, the way a leaf held up to the sun is.
       */
      albedo *= 0.52 + vSway * 0.72;
      albedo = mix(albedo, vec3(dot(albedo, vec3(0.33))) * 1.35, vSway * 0.28);

      // Fine grain along the blade, so a surviving strip is not flat paint.
      detail = 0.90 + vnoise(vWorldPos.xz * 34.0 + vSway * 6.0) * 0.20;
      joint = 1.0;
    } else {
    float frond = fbm(uv * 4.5) * 0.78 + vnoise(uv * 11.0) * 0.22;
    if (frond < 0.47) discard;
    detail = 0.66 + frond * 0.62;
    // Veining, so the surviving leaf mass is not a flat green blob.
    detail += vnoise(uv * 40.0) * 0.10;
    joint = 1.0;
    }
  } else if (surf < 4.5) {
    /*
     * Crystal: faceted, and reflective at grazing angles.
     *
     * Facets come from quantising a noise field into flat cells, each getting
     * its own constant brightness — which is what a cut stone does. On top of
     * that a Fresnel term brightens the silhouette, so the edges of a crystal
     * catch light the way glass does and it stops reading as tinted jelly.
     */
    vec2 fc = floor(uv * 4.0 + vec2(fbm(uv * 2.0) * 2.0));
    float facet = hash21(fc);
    detail = 0.66 + facet * 0.70;
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    albedo = mix(albedo, vec3(1.0), fres * 0.5);
    detail += fres * 0.45;
    joint = mix(1.0, joint, 0.4);
  } else if (surf < 5.5) {
    // Metal: brushed along the face, with panel lines and rivets at the corners.
    detail = 0.88 + vnoise(vec2(uv.x * 60.0, uv.y * 3.0)) * 0.20;
    vec2 q = abs(fract(uv * 0.5) - 0.5);
    detail -= (1.0 - smoothstep(0.0, 0.03, min(q.x, q.y))) * 0.22;
    float stud = 1.0 - smoothstep(0.06, 0.10, length(seam - 0.12));
    detail += stud * 0.30;
  } else if (surf < 6.5) {
    /*
     * Turf and biomass: fine upright fibres, dense enough to read as growth.
     *
     * The fibres alone were not enough. At any distance the grain averages out
     * and what is left is one flat sheet of colour with a grid of block seams
     * ruled across it — which is what a lawn of this looked like: not ground,
     * but graph paper. What was missing is variation at the scale you actually
     * see, so there are now two more octaves above the grain: a slow drift
     * across many blocks, and a per-block tint so no two cells match.
     */
    float blade = vnoise(vec2(uv.x * 46.0, uv.y * 9.0));
    detail = 0.72 + blade * 0.40 + fbm(uv * 4.0) * 0.22;
    // Patchiness over metres, the way real ground is thicker in some places.
    detail *= 0.88 + fbm(vWorldPos.xz * 0.055) * 0.30;
    // And a per-cell tint, which is what breaks the ruled grid.
    detail *= 0.93 + vnoise(floor(vWorldPos.xz) * 0.79) * 0.16;
    // Clumps of growth standing slightly proud, on the top faces only.
    if (N.y > 0.5) {
      float clump = fbm(vWorldPos.xz * 0.42);
      albedo *= mix(vec3(0.94, 1.00, 0.92), vec3(1.05, 1.02, 0.90), clump);
    }
  } else if (surf < 7.5) {
    // Ice: mostly clear, cut by sparse fracture veins.
    float vein = abs(fbm(uv * 3.0) - 0.5);
    detail = 1.06 - smoothstep(0.0, 0.07, vein) * 0.18;
    detail += vnoise(uv * 30.0) * 0.06;
  } else if (surf < 8.5) {
    // Ore: host rock, with bright nodules of the metal set into it.
    detail = 0.72 + fbm(uv * 7.0) * 0.26;
    float node = smoothstep(0.60, 0.78, vnoise(uv * 9.0 + 1.3));
    detail += node * 0.85;
    albedo = mix(albedo * 0.55, albedo, 0.35 + node * 0.65);
  } else if (surf < 9.5) {
    // Panels and beacons: an even glow behind a fine grid.
    vec2 g = abs(fract(uv * 3.0) - 0.5);
    detail = 1.0 - (1.0 - smoothstep(0.0, 0.06, min(g.x, g.y))) * 0.28;
  } else if (surf > 13.5 && surf < 14.5) {
    /*
     * The plasma sheet.
     *
     * Two flows crossing at different speeds, plus a set of sharp caustic
     * threads riding on top of them. One flow alone drifts like fog; the
     * threads are what make it read as energy under tension rather than as a
     * coloured pane, and because they are driven by the same noise that moves
     * the flow they wander instead of marching.
     */
    float flow = fbm(uv * 2.4 + vec2(uTime * 0.31, uTime * -0.19));
    float cross = fbm(uv * 4.1 - vec2(uTime * 0.17, uTime * 0.26));
    float thread = pow(max(0.0, sin((uv.x + uv.y) * 9.0 - uTime * 2.2 + flow * 7.0)), 9.0);
    detail = 0.62 + flow * 0.75 + cross * 0.35 + thread * 0.9;

    /*
     * Contact.
     *
     * Where something is in the sheet it lights up in a disc that widens as it
     * fades, so entering, leaving or brushing against it all read as a ripple
     * spreading from the point of contact. Measured in world space — the mark
     * belongs to the place that was touched, not to the block that happens to
     * be drawing it, so it crosses block boundaries as one circle.
     */
    float mark = 0.0;
    for (int i = 0; i < ${TOUCH_SLOTS}; i++) {
      float life = uTouch[i].w;
      if (life <= 0.0) continue;
      // Young marks are tight and fierce; old ones are wide and faint.
      float spread = 0.35 + (1.0 - life) * 2.6;
      float d = distance(vWorldPos, uTouch[i].xyz);
      float disc = smoothstep(spread, 0.0, d);
      // A brighter rim at the leading edge, so it reads as a ripple going out
      // rather than as a spotlight fading in place.
      float rim = smoothstep(0.22, 0.0, abs(d - spread * 0.72));
      mark += life * (disc * 0.75 + rim * life * 0.9);
    }
    mark = min(mark, 2.2);
    detail += mark * 2.4;
    // The sheet also thickens where it is struck, so contact is visible even
    // against a bright sky where extra glow alone would be lost.
    fieldMark = mark;
    albedo = mix(albedo, vec3(0.85, 0.95, 1.0), min(0.8, mark * 0.55));
    joint = 1.0;
  } else if (surf > 14.5 && surf < 15.5) {
    /*
     * Still water.
     *
     * Two noise fields drifting at different speeds and slightly different
     * directions. One alone slides like a sheet of plastic being pulled past;
     * two crossing gives the slow interference that reads as a surface
     * breathing rather than translating.
     */
    vec2 w = uv * 0.85;
    float a = fbm(w + vec2(uTime * 0.045, uTime * 0.03));
    float b = fbm(w * 2.3 - vec2(uTime * 0.06, uTime * 0.035));
    detail = 0.86 + a * 0.28 + b * 0.18;
    // Glints: brief, tight, and steered by the same noise that moves the
    // water, so they travel with the ripples instead of across them.
    float glint = pow(max(0.0, sin((uv.x + uv.y) * 4.5 + (a + b) * 7.0 - uTime * 1.1)), 14.0);
    detail += glint * 0.9;
    joint = 1.0;
  } else if (surf > 21.5 && surf < 23.5) {
    /*
     * The two windings of a resonant transformer.
     *
     * One branch, because they are the same pattern at two scales — which is
     * also the truth of it: a primary and a secondary differ in the gauge of
     * the wire and the number of turns, not in what they are.
     *
     * Banded off **world height** rather than the face's own coordinate. That
     * is the whole trick: a pattern keyed to the block restarts at every block
     * boundary, so a column of them reads as a stack of hoops. Keyed to where
     * the fragment actually is in the world, the turns run continuously up the
     * whole coil however many blocks tall it is.
     */
    float fine = surf > 22.5 ? 26.0 : 3.2;
    float turn = fract(vWorldPos.y * fine);

    /*
     * A round wire, shaded across its section.
     *
     * A sine of the turn gives the curvature — bright along the crown of each
     * wire and dark down in the valley between two — which is what makes a
     * winding read as a stack of cylinders rather than as painted stripes. The
     * gap is where the daylight is on a primary and where the enamel is thin
     * on a secondary.
     */
    float round_ = sin(turn * 3.14159);
    detail = 0.55 + pow(max(round_, 0.0), 0.65) * 0.85;

    if (surf < 22.5) {
      /*
       * The primary: heavy bare copper, spaced.
       *
       * A hard dark line between turns, because on a real primary you can see
       * straight through the gap to whatever is behind it. Without the gap it
       * is a corrugated pipe.
       */
      detail *= smoothstep(0.06, 0.22, round_);
      // Bare metal takes a specular streak along the crown of each turn.
      detail += pow(max(round_, 0.0), 14.0) * 0.55;
    } else {
      /*
       * The secondary: many turns, tight, under enamel.
       *
       * Softer between turns — enamelled wire wound close has no daylight in
       * it — plus a slow drift so the whole column is not mechanically even.
       * A perfectly regular secondary looks printed.
       */
      detail *= 0.72 + 0.28 * smoothstep(0.0, 0.35, round_);
      detail *= 0.94 + vnoise(vec2(vWorldPos.y * 3.1, uv.x * 2.0)) * 0.12;
      // The coating's sheen, which is where the red comes from being lit.
      detail += pow(max(round_, 0.0), 22.0) * 0.30;
    }
    joint = 1.0;
  } else if (surf > 20.5 && surf < 21.5) {
    /*
     * Glass. Very nearly nothing.
     *
     * The first version drew a bright bevel at every block boundary, on the
     * reasoning that a transparent cube only reads as a *window* if you can see
     * where one pane ends and the next begins. That is true of a window in a
     * wall and quite wrong for the thing people actually build with glass: put
     * up an aquarium and the bevel is a grid of cubes hanging in front of the
     * water, which is the one thing the glass was there not to do.
     *
     * So there is no seam and no grain. Faces between two glass blocks are
     * already culled by the mesher — a wall is one sheet, not a stack of panes
     * — and with the bevel gone there is nothing left to give the grid away.
     *
     * What remains is a Fresnel sheen and nothing else. Looking straight
     * through, glass is a hole; turned edge-on it catches the light and goes
     * bright. That is both what real glass does and the only thing keeping a
     * pane findable while you are building with it, so it is the one feature
     * worth having.
     */
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    detail = 1.0 + fres * 1.6;
    albedo = mix(albedo, vec3(1.0), fres * 0.75);
    /*
     * Opacity rises with the angle too, and only with the angle.
     *
     * Face-on the pane is as close to absent as the blend allows, so a tank of
     * water behind it is barely tinted; edge-on it firms up enough that the
     * structure reads as glazed from outside. A constant alpha cannot do both.
     */
    fieldMark = fres * 0.55;
    joint = 1.0;
  } else if (surf > 23.5) {
    /*
     * What burns under the Realm.
     *
     * Ahead of the drake branch and not after it, because that branch is the
     * chain's catch-all — surf > 16.5 with nothing above it — and anything
     * added past twenty would otherwise be drawn as a drake. Given the same
     * Fresnel term and the same per-animal flare, since these have exactly the
     * drake's problem: they carry their own light, and there is more than one
     * of them in a world.
     */
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    wyrmSurface(surf, uv, N, uTime, fres, uDrakeFlare, albedo, detail, selfGlow);
    joint = 1.0;
  } else if (surf > 16.5) {
    /*
     * The drake.
     *
     * Last in the chain and given its own file, because it is the only thing
     * here that is lit from inside — everything above returns a multiplier on
     * an albedo and this returns a colour as well.
     */
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    drakeSurface(surf, uv, N, uTime, fres, uDrakeFlare, albedo, detail, selfGlow);
    joint = 1.0;
  } else if (surf > 15.5) {
    /*
     * Falling water.
     *
     * The face coordinate is built so that uv.y is world height on every side
     * face, which means a single downward scroll works on all four without
     * knowing which way the fall is facing. Vertical threads over a scrolling
     * noise give the ropey look of water in a column; the bright bands riding
     * down it are what make the motion legible at a glance, since a uniform
     * texture sliding downward reads as a still image.
     */
    float fall = uv.y * 3.0 + uTime * 2.6;
    float streak = fbm(vec2(uv.x * 7.0, fall * 0.55));
    float thread = pow(max(0.0, sin(uv.x * 26.0 + streak * 9.0)), 3.0);
    detail = 0.70 + streak * 0.52 + thread * 0.42;
    detail += pow(max(0.0, sin(fall * 1.5)), 6.0) * 0.38;
    joint = 1.0;
  } else {
    /*
     * Bodies: cloth, skin, hair and leather.
     *
     * Handed to the shared routine rather than written out here, because the
     * bag's preview panel draws the same figure with a different material and
     * the two have to agree — otherwise the avatar you choose is not the one
     * you walk around in.
     */
    detail = bodyDetail(surf, uv);
    joint = 1.0;
  }

  detail *= mix(0.80, 1.0, joint);

  vec3 shaded = albedo * clamp(detail, 0.0, 2.2);
  vec3 col = shaded * light;

  // Emissive blocks ignore the sun entirely and drive the bloom pass. The
  // pattern rides along, so a vein of ore glows in its own shape rather than
  // as a uniform block of light.
  col = mix(col, shaded * uGlowBoost, vEmissive);

  // Light the surface makes for itself. Added rather than mixed, so a vein
  // stays the colour it is over black hide instead of tinting toward it, and
  // so it clears the bloom threshold on its own account.
  col += selfGlow * uGlowBoost;

  // Block highlight: tint the face under the cursor.
  vec3 cellDist = abs(floor(vWorldPos - N * 0.01) - uHighlightPos);
  float onCell = step(cellDist.x + cellDist.y + cellDist.z, 0.5);
  col += uHighlight * onCell * 0.35;

  // Exponential-squared fog, matched to the sky horizon colour.
  float dist = length(vWorldPos - cameraPosition);
  float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(f, 0.0, 1.0));

  /*
   * Measured flat, so the reveal is a growing disc on the ground rather than a
   * bubble. A sphere would uncover the sky above you before the ground beside
   * you, which is precisely backwards for "and the earth".
   */
  if (uReveal >= 0.0) {
    float far = distance(vWorldPos.xz, uRevealAt.xz);
    // max() so a soft edge of zero cannot make both edges of the smoothstep the
    // same value, which is undefined and on some drivers is a hard ring.
    float show = 1.0 - smoothstep(uReveal - max(uRevealSoft, 0.001), uReveal, far);
    if (show < 0.004) discard;
    col *= show;
  }

  /*
   * The plants, on their own clock.
   *
   * Discarded rather than darkened: a leaf faded to black is a black leaf, and
   * an earth waiting for its third day wants bare ground, not soot on it.
   *
   * Foliage only, and deliberately not Turf. Turf is the grass-topped ground
   * block and it is load-bearing — discarding it would punch holes straight
   * through the landscape and show the sky under a hillside. Foliage is the
   * transparent, non-solid growth (leaves, verdure, blossom), which is exactly
   * the set that can be taken away leaving the earth still standing.
   */
  if (uLeaf >= 0.0 && abs(surf - 3.0) < 0.5) {
    float leafFar = distance(vWorldPos.xz, uRevealAt.xz);
    float grown = 1.0 - smoothstep(uLeaf - max(uRevealSoft, 0.001), uLeaf, leafFar);
    if (grown < 0.004) discard;
    col *= grown;
  }

  gl_FragColor = vec4(col, clamp(vAlpha * uOpacityScale + fieldMark * 0.35, 0.0, 1.0));
}
`;

/** A body's own material, and the one uniform that is not shared with the world. */
export interface BodyMaterial {
  material: THREE.ShaderMaterial;
  /** 1 at rest; higher while this particular animal is putting on a display. */
  setFlare(v: number): void;
}

export interface TerrainMaterials {
  opaque: THREE.ShaderMaterial;
  translucent: THREE.ShaderMaterial;
  /** World-space integer coords of the block under the cursor, or far away. */
  setHighlight(x: number, y: number, z: number): void;
  setFogDensity(d: number): void;
  setLampIntensity(v: number): void;
  /** How sharply it falls off: 2 for the headlamp, nearer 1 for the shard. */
  setLampFalloff(v: number): void;
  /**
   * The one light that casts, and the height field it is marched against.
   *
   * @param strength 0 turns shadows off — no body up, or the field not ready.
   */
  setShadow(
    map: THREE.Texture | null, originX: number, originZ: number,
    span: number, dir: THREE.Vector3, strength: number,
  ): void;
  /**
   * How far the held light reaches, in blocks.
   *
   * Was a fixed 22 — right for a helmet lamp and wrong for anything you can
   * turn up. The Lumen Shard sets it per stage, so the brightest setting throws
   * light most of the way to the fog rather than a little further than arm's
   * reach with more glare on it.
   */
  setLampRange(v: number): void;
  /** Advance the shimmer clock. */
  setTime(t: number): void;
  /** How hard the wind leans the plants. 0 is dead still, 1 a steady breeze. */
  setWind(v: number): void;
  /**
   * A private copy of the body material, with a flare of its own.
   *
   * The flare used to be one global uniform, on the grounds that there was
   * exactly one drake in a world — and the note in `drakeSurface` said in as
   * many words that a second one would have to become an attribute or a second
   * material, and that it would be obvious because they would flash in unison.
   * A second one arrived, so here is the second material.
   *
   * It shares everything that is genuinely global — the suns, the moons, the
   * fog, the clock — because those uniforms hold live references to the same
   * objects the terrain passes read. Only the flare is its own. Registered with
   * the pass list too, so fog density and lamp intensity keep reaching it; they
   * are set by hand rather than by reference, and a body that quietly stopped
   * fogging with the world would be a very hard thing to notice.
   */
  bodyMaterial(): BodyMaterial;
  /**
   * Report a contact with a plasma field, in world space.
   *
   * Repeated contacts at nearly the same place refresh the existing mark
   * rather than opening a new one, so something standing in a sheet glows
   * steadily instead of stacking eight ripples on one spot.
   */
  touchField(x: number, y: number, z: number): void;
  /** Age the contact marks. */
  updateTouches(dt: number): void;
  lampOn: boolean;
}

export function createTerrainMaterials(state: LightingState): TerrainMaterials {
  const highlightPos = new THREE.Vector3(1e9, 1e9, 1e9);
  /*
   * One array of marks, shared by both passes.
   *
   * A field sheet can end up in either the opaque or the translucent pass
   * depending on what it is made of, and two independent copies would let the
   * same contact ripple twice at slightly different times.
   */
  const touches: THREE.Vector4[] = [];
  for (let i = 0; i < TOUCH_SLOTS; i++) touches.push(new THREE.Vector4(0, 0, 0, 0));
  const clock = { value: 0 };
  /**
   * How hard it is blowing, as a multiplier on the plants' lean.
   *
   * Shared with the body material and everything else built from `shared`, so
   * a gust reaches every plant in the world through one number. Starts at a
   * breeze rather than nothing: still air is the one setting that makes the
   * whole effect look broken rather than calm, because a field frozen mid-lean
   * is indistinguishable from a field that has no wind code at all.
   */
  const wind = { value: 1 };
  /*
   * The terrain passes' own flare, which never moves off 1.
   *
   * No drake part is drawn through them — each animal gets its own material —
   * but the uniform still has to exist, because one fragment shader serves
   * every surface and it references `uDrakeFlare` unconditionally.
   */
  const inertFlare = { value: 1 };

  const shared = (flare: { value: number } = inertFlare) => ({
    uSunDir: { value: state.sunDir },
    uSunColor: { value: state.sunColor },
    uMoonDir: { value: state.moonDir },
    uMoonColor: { value: state.moonColor },
    uAmbient: { value: state.ambient },
    uFogColor: { value: state.fogColor },
    uFogDensity: { value: 0.0075 },
    uGlowBoost: { value: 1.30 },
    uOpacityScale: { value: 1.0 },
    uReveal: { value: -1 },
    uRevealSoft: { value: 12 },
    uRevealAt: { value: new THREE.Vector3() },
    uLeaf: { value: -1 },
    uHighlight: { value: new THREE.Color(0.5, 0.9, 1.0) },
    uHighlightPos: { value: highlightPos },
    uLampColor: { value: new THREE.Color(0.72, 0.88, 1.0) },
    uLampRange: { value: 22 },
    uLampFalloff: { value: 2 },
    uShadowMap: { value: null },
    uShadowOrigin: { value: new THREE.Vector2() },
    uShadowSpan: { value: 512 },
    uShadowDir: { value: new THREE.Vector3(0, 1, 0) },
    uShadowStrength: { value: 0 },
    uLampIntensity: { value: 0.2 },
    uTime: clock,
    uWind: wind,
    uDrakeFlare: flare,
    uTouch: { value: touches },
    // Propagated block light is monochrome, so it carries a fixed tint rather
    // than the hue of whichever ore emitted it. The gain is deliberately below
    // the primary sun's: veins can run to hundreds of blocks, and anything
    // near full strength turns a large one into a white-out.
    uBlockLightColor: { value: new THREE.Color(1.0, 0.82, 0.62) },
    uBlockLightGain: { value: 0.55 },
  });

  const opaque = new THREE.ShaderMaterial({
    uniforms: shared(),
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.FrontSide,
  });

  const translucent = new THREE.ShaderMaterial({
    uniforms: shared(),
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  /*
   * Everything drawn through this shader, so the by-hand uniforms reach it all.
   *
   * Fog density and lamp intensity are pushed rather than referenced, unlike
   * the sun and moon arrays — so a material left off this list keeps whatever
   * it was built with and slowly diverges from the world around it. Which is
   * exactly the sort of thing you would not notice until an animal stayed
   * crisp in fog that had swallowed the hillside behind it.
   */
  const passes: THREE.ShaderMaterial[] = [opaque, translucent];

  return {
    opaque,
    translucent,
    lampOn: true,
    setHighlight(x, y, z) {
      highlightPos.set(x, y, z);
    },
    setFogDensity(d) {
      for (const m of passes) m.uniforms.uFogDensity.value = d;
    },
    setTime(t) {
      clock.value = t;
    },
    setWind(v) {
      wind.value = v;
    },

    bodyMaterial() {
      const flare = { value: 1 };
      const material = new THREE.ShaderMaterial({
        uniforms: shared(flare),
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.FrontSide,
      });
      passes.push(material);
      return {
        material,
        setFlare(v: number) {
          flare.value = v;
        },
      };
    },

    touchField(x, y, z) {
      let free = -1;
      let faintest = 0;
      for (let i = 0; i < touches.length; i++) {
        const t = touches[i];
        // Close enough to be the same contact: refresh it in place.
        if (t.w > 0 && (t.x - x) ** 2 + (t.y - y) ** 2 + (t.z - z) ** 2 < 1.44) {
          t.set(x, y, z, 1);
          return;
        }
        if (t.w <= 0 && free < 0) free = i;
        if (t.w < touches[faintest].w) faintest = i;
      }
      // No free slot means eight things are in the sheet at once; the faintest
      // mark is the one nobody will miss.
      touches[free >= 0 ? free : faintest].set(x, y, z, 1);
    },

    updateTouches(dt) {
      // A mark lasts about a second: long enough to read as a ripple spreading
      // out, short enough that walking through leaves a trail not a smear.
      for (const t of touches) if (t.w > 0) t.w = Math.max(0, t.w - dt * 1.1);
    },

    setLampIntensity(v) {
      for (const m of passes) m.uniforms.uLampIntensity.value = v;
    },

    setLampRange(v) {
      for (const m of passes) m.uniforms.uLampRange.value = v;
    },

    setLampFalloff(v) {
      for (const m of passes) m.uniforms.uLampFalloff.value = v;
    },

    setShadow(map, originX, originZ, span, dir, strength) {
      for (const m of passes) {
        m.uniforms.uShadowMap.value = map;
        (m.uniforms.uShadowOrigin.value as THREE.Vector2).set(originX, originZ);
        m.uniforms.uShadowSpan.value = span;
        (m.uniforms.uShadowDir.value as THREE.Vector3).copy(dir);
        m.uniforms.uShadowStrength.value = strength;
      }
    },
  };
}
