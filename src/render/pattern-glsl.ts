/**
 * Noise, shared by every shader that draws a procedural surface.
 *
 * The terrain shader and the held-tool shader generate their detail the same
 * way and must agree on it — a rifle's chassis and a wall of alloy plate that
 * shimmered out of step would look like two different materials with the same
 * name. Keeping one copy of the source is the only way to guarantee they do
 * not drift, since there is no way to call a GPU function from another
 * program.
 *
 * A CPU mirror of these lives in `surface-pattern.ts`, for the inventory
 * icons. That one genuinely cannot be shared, and is marked as the duplicate
 * it is.
 */
export const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(127.31, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

/** Smooth value noise. Cheap, and the only noise this needs. */
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  return vnoise(p) * 0.55 + vnoise(p * 2.3) * 0.28 + vnoise(p * 5.1) * 0.17;
}

/*
 * The coordinate a face is textured in.
 *
 * Picked from the dominant axis of the normal, which for axis-aligned voxel
 * faces is exact rather than a blend — so there is none of the smearing a
 * true triplanar projection gives on a cube.
 */
vec2 faceUV(vec3 P, vec3 N) {
  vec3 a = abs(N);
  if (a.y > 0.5) return P.xz;
  if (a.x > 0.5) return P.zy;
  return P.xy;
}
`;

/**
 * The surfaces a body wears: cloth, skin, hair and leather.
 *
 * Shared, because two different shaders draw the same figure. The world draws
 * it lit by the suns; the bag's preview panel draws it unlit, so the colours
 * read as chosen rather than as the weather happens to render them. Those are
 * two materials by design — but they must agree on what a shirt looks like, or
 * the avatar you pick in the bag is not the avatar you get.
 *
 * Returns a multiplier on the surface's own colour.
 */
export const BODY_GLSL = /* glsl */ `
float bodyDetail(float surf, vec2 uv) {
  float d = 1.0;
  if (surf < 10.5) {
    /*
     * Cloth: an actual weave, and a visible one.
     *
     * The first version ran at sixty cycles per unit with a tenth of a stop of
     * contrast, which on a figure half a unit wide is both too fine to resolve
     * and too faint to notice — it measured as texture and looked like paint.
     * This is coarser and far stronger: you are meant to see the cloth from a
     * few paces, not on inspection.
     *
     * Warp and weft are perpendicular ripples whose turn to catch the light
     * alternates cell by cell. That over-under is what makes it read as woven
     * rather than as corrugation.
     */
    float warp = sin(uv.x * 34.0);
    float weft = sin(uv.y * 34.0);
    float over = mod(floor(uv.x * 17.0) + floor(uv.y * 17.0), 2.0);
    d = 0.80 + mix(warp, weft, over) * 0.26 + vnoise(uv * 70.0) * 0.14;
    // Folds and slack, so a garment is not uniformly taut.
    d += fbm(uv * 9.0) * 0.26 - 0.13;
    /*
     * Seams.
     *
     * A garment is panels stitched together, and the stitch lines are most of
     * what tells you it is clothing rather than a painted surface — so they
     * are drawn explicitly instead of being left to noise.
     */
    vec2 seamP = abs(fract(uv * 2.0) - 0.5);
    d -= (1.0 - smoothstep(0.0, 0.02, min(seamP.x, seamP.y))) * 0.30;
  } else if (surf < 11.5) {
    // Skin: still the quietest surface here — anything more than a faint
    // unevenness stops reading as skin and starts reading as damage — but no
    // longer so quiet it may as well not exist.
    d = 0.93 + fbm(uv * 26.0) * 0.17 + vnoise(uv * 64.0) * 0.05;
  } else if (surf < 12.5) {
    // Hair: strands running down, clumped by a coarser wave so it falls in
    // locks rather than as a brushed sheet.
    float lock = fbm(vec2(uv.x * 11.0, uv.y * 2.4));
    float strand = vnoise(vec2(uv.x * 62.0 + lock * 4.0, uv.y * 7.0));
    d = 0.68 + strand * 0.44 + lock * 0.30;
  } else {
    // Leather: pebbled grain with creases pressed into it — boots, gloves,
    // belts, the things that crease because they are worn.
    d = 0.78 + vnoise(uv * 26.0) * 0.38;
    float crease = abs(fbm(uv * 13.0) - 0.5);
    d -= (1.0 - smoothstep(0.0, 0.09, crease)) * 0.26;
  }
  return d;
}
`;

/**
 * The drake's three surfaces.
 *
 * Everything else in this file returns a multiplier and stops there, because
 * everything else is lit by the world. These are not: the point of the animal
 * is that it carries its own light, so each of them also returns a `glow` that
 * is added *after* the lighting sum and drives the bloom pass. A neon vein that
 * dimmed at dusk would be a painted stripe.
 *
 * All three pulse off the same clock. They are one creature and its light is
 * one process — veins, belly and eyes brightening out of step would read as
 * three separate lamps bolted to a lizard.
 *
 * @param fres grazing-angle term, passed in because the glister on the flecks
 *             needs a view direction and this function has no business
 *             knowing where the camera is.
 */
export const DRAKE_GLSL = /* glsl */ `
void drakeSurface(
  float surf, vec2 uv, vec3 N, float t, float fres, float flare,
  inout vec3 albedo, out float detail, out vec3 glow
) {
  /*
   * The pulse: a slow breath with a fast tremor riding on it.
   *
   * The breath alone is a lamp on a dimmer. The tremor is what makes it read
   * as something unstable rather than something switched on — and because it
   * is keyed to the surface coordinate as well as to time, it travels along a
   * limb instead of flashing the whole animal at once.
   */
  float breath = 0.62 + 0.38 * sin(t * 1.7);
  float tremor = 0.90 + 0.10 * sin(t * 13.0 + uv.x * 5.0 + uv.y * 3.0);
  /*
   * The flare is 1 at rest and rises when he decides to show off.
   *
   * Driven from outside as a plain uniform, which is only legitimate because
   * there is exactly one drake in a world — a global that reaches precisely one
   * animal is a per-animal value with none of the machinery. The moment there
   * are two, this has to become an attribute or a second material, and it will
   * be obvious, because they will flash in unison.
   *
   * It multiplies the pulse rather than being added on top, so a display is the
   * same light burning harder and stays the colour he already is.
   */
  float pulse = breath * tremor * flare;

  glow = vec3(0.0);

  if (surf < 17.5) {
    /*
     * Hide: black scale, purple flecks.
     *
     * The plates are deliberately dark — the whole animal is meant to be a
     * silhouette that the glowing parts are cut out of, and a mid-grey lizard
     * with lights on is a different creature entirely. The flecks are the top
     * few per cent of a noise field, so they are sparse and scattered rather
     * than a speckled paint job.
     */
    float plate = vnoise(uv * 6.5);
    detail = 0.30 + plate * 0.34;
    // Seams between the scales, pressed in rather than drawn on.
    float seam = abs(fbm(uv * 4.5) - 0.5);
    detail -= (1.0 - smoothstep(0.0, 0.055, seam)) * 0.14;
    detail += vnoise(uv * 21.0) * 0.08;

    float field = vnoise(uv * 17.0 + 4.7);
    float fleck = smoothstep(0.76, 0.93, field);
    /*
     * Glistening, which is a thing that happens at an angle.
     *
     * A fleck that is simply bright is a purple dot. One whose brightness is
     * mostly the Fresnel term only lights up as the body turns through it, so
     * the back of a wingbeat sparkles and the front does not — which is what
     * makes it look like a mineral set into the skin.
     */
    float shine = fleck * (0.22 + fres * 2.1) * (0.75 + 0.25 * sin(t * 2.6 + field * 60.0));
    albedo = mix(albedo, vec3(0.40, 0.09, 0.72), fleck * 0.9);
    detail += fleck * 0.45;
    // The flecks join in, so a display lights the whole animal rather than
    // just the neon parts — otherwise the black of him stays black and it
    // reads as three strips brightening instead of one creature.
    glow = vec3(0.52, 0.10, 0.92) * shine * 0.85 * flare;
  } else if (surf > 19.5) {
    /*
     * White crystal hide.
     *
     * Built from the same two ideas as the block crystal — quantised facets
     * with their own flat brightness, and a Fresnel rim that lights the
     * silhouette — but kept far paler and much less contrasty, because this is
     * a body rather than a gemstone and a creature made of hard facets reads as
     * faceted armour rather than as skin over bone.
     *
     * The flecks are the same purple, and it matters that they are: she is the
     * black one in a different material, not a different animal. Against white
     * they read as inclusions frozen in the crystal instead of glints on a dark
     * plate, which is the same fleck doing a different job.
     */
    vec2 fc = floor(uv * 3.2 + vec2(fbm(uv * 1.7) * 2.0));
    float facet = hash21(fc);
    detail = 0.78 + facet * 0.42;
    // A grain inside the facets, so a large flat panel is not a flat panel.
    detail += vnoise(uv * 14.0) * 0.10;
    // Seams between facets, pressed in rather than drawn on.
    float edge = abs(fbm(uv * 3.6) - 0.5);
    detail -= (1.0 - smoothstep(0.0, 0.045, edge)) * 0.16;

    // Glass takes the light at a glance, so the rim goes almost white.
    albedo = mix(albedo, vec3(1.0), fres * 0.55);
    detail += fres * 0.55;

    float field = vnoise(uv * 15.0 + 4.7);
    float fleck = smoothstep(0.78, 0.94, field);
    float shine = fleck * (0.30 + fres * 1.7) * (0.75 + 0.25 * sin(t * 2.6 + field * 60.0));
    albedo = mix(albedo, vec3(0.46, 0.12, 0.80), fleck * 0.72);
    detail += fleck * 0.30;
    glow = vec3(0.56, 0.14, 0.95) * shine * 0.75 * flare;
  } else if (surf < 18.5) {
    /*
     * Wing membrane, veined underneath.
     *
     * Ridged noise — the distance to the zero crossing of an fbm — gives lines
     * that wander and fork instead of the parallel scratches a plain threshold
     * produces. Two octaves of it: a few thick trunks and a finer web hung off
     * them, which is what branching actually looks like.
     */
    float t1 = abs(fbm(uv * 1.9) - 0.5);
    float t2 = abs(fbm(uv * 4.6 + 11.3) - 0.5);
    float trunk = 1.0 - smoothstep(0.0, 0.040, t1);
    float web = (1.0 - smoothstep(0.0, 0.022, t2)) * 0.75;
    float vein = clamp(trunk + web, 0.0, 1.0);

    /*
     * Only the underside carries them.
     *
     * Stated here rather than by giving the top and bottom of the wing
     * different geometry, because they are one membrane — and a wing whose
     * pattern shows through from above would lose the whole effect of it
     * flashing at you only on the downbeat.
     */
    float under = smoothstep(0.15, 0.75, -N.y);

    // A charge running outward along the vein, so it flows rather than blinks.
    float flow = 0.5 + 0.5 * sin(t * 2.4 - t1 * 110.0 - uv.y * 1.5);
    // Blue at the root, green at the tip, and the boundary drifts.
    vec3 hue = mix(
      vec3(0.10, 1.00, 0.52),
      vec3(0.12, 0.72, 1.00),
      clamp(0.5 + 0.5 * sin(uv.x * 1.3 + t * 0.35), 0.0, 1.0)
    );

    detail = 0.26 + vnoise(uv * 8.0) * 0.18;
    // The membrane is thin: a faint sheen where the light rakes across it.
    detail += fres * 0.30;
    albedo = mix(albedo, hue * 0.45, vein * under * 0.7);
    /*
     * Bright enough to bloom, and no brighter.
     *
     * The bloom pass thresholds at just above lit terrain, so anything here has
     * to clear that on its own to read as neon rather than as paint — but a
     * vein that peaks at three or four times it stops being a line and becomes
     * a white smear with a colour around it, which loses the branching that is
     * the whole point of drawing veins.
     */
    glow = hue * vein * under * (0.45 + flow * 1.5) * pulse * 1.1;
  } else {
    /*
     * Belly, eyes and spines: lit from inside.
     *
     * No fine detail at all — the point of this surface is that you cannot
     * see a surface, only the light coming through one. What structure there
     * is comes from a slow band travelling along it, which reads as something
     * circulating under the skin.
     */
    float cell = fbm(uv * 3.2);
    detail = 0.55 + cell * 0.55;
    float band = 0.5 + 0.5 * sin(uv.y * 4.5 - t * 1.5 + cell * 4.0);
    albedo = mix(albedo, vec3(0.40, 0.92, 1.0), 0.6);
    glow = vec3(0.20, 0.80, 1.05) * (0.85 + band * 0.55) * pulse * 1.6;
  }
}
`;

/**
 * What burns under the Realm.
 *
 * The same contract `drakeSurface` has — a multiplier *and* a colour added
 * after the lighting sum — because these two have the same problem the drake
 * did: they are meant to be seen in a world lit by nothing but the lava they
 * are standing over, and a creature that took only the world's light would be a
 * silhouette with no features at any hour of a day that has no hours.
 *
 * They deliberately share almost nothing else. The demon is a *breach*: a thin
 * cooled crust with something molten showing through wherever it has cracked,
 * so the pattern is cellular and the light is in the gaps. The Great Dragon is
 * the opposite reading — his plates are whole, and the fire on him runs in
 * bands that follow the body. One looks like it is failing to contain
 * something. The other looks like it decided how it would burn.
 *
 * ## Why the heat crawls
 *
 * Both scroll their glow slowly along the body rather than pulsing it in place.
 * A creature that brightens all over at once reads as a lamp somebody is
 * dimming; heat that *moves* reads as something circulating, and it costs one
 * term. The demon's crawls fast and unevenly, like a fire finding a way out.
 * The Great Dragon's is slow and even, and only breaks rhythm when he is about
 * to breathe — which is `flare`, and is the one warning the player gets.
 */
export const WYRM_GLSL = /* glsl */ `
void wyrmSurface(
  float surf, vec2 uv, vec3 N, float t, float fres, float flare,
  inout vec3 albedo, out float detail, out vec3 glow
) {
  glow = vec3(0.0);

  if (surf < 24.5) {
    /*
     * Dragon demon: crust over molten rock.
     *
     * Cells first — a scattered field quantised into plates, so the crust has
     * a shape rather than being noise with a threshold on it. The *edges*
     * between plates are where the light is, found the same way the drake's
     * veins are: the distance to the zero crossing of an fbm gives lines that
     * wander and fork instead of a grid.
     */
    float crust = fbm(uv * 5.5);
    detail = 0.24 + crust * 0.30;

    float crack = abs(fbm(uv * 3.1 + vec2(0.0, t * 0.07)) - 0.5);
    float seam = 1.0 - smoothstep(0.0, 0.085, crack);

    /*
     * A second, finer set of cracks that actually moves.
     *
     * The wide ones are structural and stay put — they are where the plates
     * meet. These are the fire working along them, which is what stops the
     * animal reading as a painted texture when it is hanging still in the air.
     */
    float run = abs(fbm(uv * 8.0 - vec2(t * 0.55, t * 0.31)) - 0.5);
    float lick = (1.0 - smoothstep(0.0, 0.05, run)) * 0.7;

    float heat = clamp(seam + lick, 0.0, 1.0);
    // Cooler at the edge of a crack, white-hot in the middle of one: a gradient
    // across the seam rather than a single colour filling it.
    vec3 hue = mix(vec3(0.95, 0.18, 0.02), vec3(1.0, 0.78, 0.30), pow(heat, 2.4));

    /*
     * The plate itself is nearly black and stays nearly black.
     *
     * Lifting it would give a red lizard, and a red lizard against a red sky
     * over red ground is invisible. What makes this thing findable in the air
     * is that it is a dark shape with fire in the cracks — the contrast is the
     * animal.
     */
    albedo = mix(albedo, hue, heat * 0.85);
    detail += heat * 0.55;

    // A faint rim, so the silhouette still exists against a lit vault.
    detail += fres * 0.30;

    /*
     * The flare rises while it is about to breathe, and the whole animal takes
     * it — the heat gathers before it comes out, which is a warning delivered
     * by the creature rather than by a health bar.
     */
    glow = hue * heat * (0.75 + fres * 0.9) * flare * 1.25;
  } else {
    /*
     * The Great Dragon: black plate, banded with fire.
     *
     * The plates are hard-edged and large — quantised off a warped grid so they
     * follow the body rather than sitting on it as a screen pattern — and they
     * stay black. Every bit of light on him is in the channels between them,
     * and it runs in *bands* across the body rather than wandering.
     */
    vec2 cell = floor(uv * 4.5 + vec2(fbm(uv * 1.9) * 1.6));
    float plate = hash21(cell);
    detail = 0.16 + plate * 0.16;

    // Pressed seams between plates: the armour reads as armour.
    float edge = abs(fbm(uv * 4.2) - 0.5);
    detail -= (1.0 - smoothstep(0.0, 0.05, edge)) * 0.10;

    /*
     * The banding.
     *
     * A travelling wave along the body, sharpened with a power so it is a set
     * of distinct hot bands and not a gradient. Warped by noise so the bands
     * bend around the shape instead of ringing it like a barcode.
     */
    float warp = fbm(uv * 2.3) * 2.6;
    float band = pow(max(0.0, sin(uv.y * 7.0 + warp - t * 0.9)), 3.5);

    /*
     * And a slower, wider swell underneath it, so there is something happening
     * even between bands. This is the part that makes him look like he is full
     * of it rather than striped with it.
     */
    float deep = 0.35 + 0.35 * sin(uv.y * 2.1 + warp * 0.5 - t * 0.45);

    float heat = clamp(band + deep * 0.55, 0.0, 1.0) * (0.55 + plate * 0.75);
    vec3 hue = mix(vec3(0.85, 0.06, 0.02), vec3(1.0, 0.55, 0.12), pow(heat, 1.8));

    albedo = mix(albedo, hue, heat * 0.72);
    detail += heat * 0.42;
    // Grazing angles catch the plate edges, which is most of what gives a large
    // dark animal any shape at all against a dark sky.
    albedo = mix(albedo, vec3(1.0, 0.42, 0.10), fres * 0.35);
    detail += fres * 0.45;

    glow = hue * heat * flare * 1.55;
  }
}
`;
