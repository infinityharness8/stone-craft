/**
 * Parse the terrain shaders the same way a driver would have to.
 *
 * The build only checks that the shader source is a valid *TypeScript string*;
 * a missing semicolon or a type mismatch inside the GLSL sails through it and
 * only shows up as a black world at runtime. This runs the real, interpolated
 * source through a GLSL grammar.
 */
import { parser } from '@shaderfrog/glsl-parser';
import type { ShaderMaterial } from 'three';
import { readFileSync, readdirSync } from 'node:fs';


let bad = 0;

/*
 * A backtick inside a GLSL comment, caught as what it is.
 *
 * This has now happened five times in this project. A shader lives in a
 * TypeScript template literal, so a backtick anywhere in it — including inside
 * a /* *\/ comment, where it is the natural way to quote a uniform's name —
 * ends the literal. The rest of the shader is then parsed as JavaScript and the
 * compiler reports a missing comma sixty lines below the actual mistake.
 *
 * Nothing downstream can catch it: the file does not compile, so every check
 * that imports it dies on the import. It has to be a text scan, and it has to
 * run first.
 */
{
  const files = readdirSync('src/render').filter((f) => f.endsWith('.ts'));
  let blocks = 0;
  let torn = 0;
  for (const f of files) {
    const src = readFileSync(`src/render/${f}`, 'utf8');
    /*
     * Every GLSL block, taken as "the marker to the next backtick".
     *
     * A stray backtick *is* the terminator, so it cannot be told from the real
     * one by looking at the delimiters. What gives it away is that the block it
     * ends is not a whole shader — braces opened and never closed. A finished
     * one always balances; a truncated one cannot.
     *
     * The first version of this check looked for a backtick on a line that also
     * mentioned `uniform` or `vec3`, and it did not catch the very mistake that
     * prompted it: the offending line said "uPresence is a scene channel", which
     * names no type at all. Guessing at the shape of the comment was the error.
     * Counting braces asks the only question that actually matters.
     */
    for (const m of src.matchAll(/\/\* glsl \*\/\s*`([^`]*)`/g)) {
      blocks++;
      const open = (m[1].match(/\{/g) ?? []).length;
      const close = (m[1].match(/\}/g) ?? []).length;
      if (open === close) continue;
      torn++;
      const line = src.slice(0, m.index).split('\n').length;
      console.log(`        src/render/${f}:${line} — shader block is cut short`
        + ` (${open} { against ${close} }); look for a backtick in a comment`);
    }
  }
  console.log(`  ${torn === 0 ? 'ok  ' : 'FAIL'}  every shader block is whole`
    + `                ${blocks} blocks in ${files.length} files`);
  if (torn) bad++;
}

/*
 * Only now are the shader files loaded, and it has to be in that order.
 *
 * A stray backtick makes the file unparseable *as TypeScript*, so anything that
 * imports it dies on the import — and static imports hoist above every line of
 * this file. The scan above would never have run. Loading them dynamically,
 * after the text has been checked, is what lets this tool report the real
 * mistake instead of dying sixty lines downstream of it.
 */
const THREE = await import('three');
const { createTerrainMaterials } = await import('../src/render/terrain-material');
const { ToolSurface, withToolSurface } = await import('../src/render/tool-material');
const { Sky } = await import('../src/render/sky');
const { createLightingState } = await import('../src/render/lighting');
const { GATE_SHADERS } = await import('../src/render/gate-field');

const mats = createTerrainMaterials({
  sunDirs: [], sunColors: [], moonDirs: [], moonColors: [],
  ambient: [0, 0, 0], fogColor: [0, 0, 0], fogDensity: 0,
  blockLightColor: [0, 0, 0], blockLightGain: 1,
} as never);

const m = (mats as unknown as Record<string, unknown>).opaque as {
  vertexShader: string; fragmentShader: string;
};



/*
 * The tool surfaces, which have never been parsed by anything.
 *
 * They are not a shader file — they are a patch applied to a stock three
 * material inside `onBeforeCompile`, a callback that only ever runs on a real
 * GPU. So every surface added since the first one has shipped on the strength
 * of it being a valid *TypeScript string*, and a missing brace in any of them
 * would have surfaced as one weapon rendering black on a phone. Running the
 * callback by hand against the stock source gives the same text a driver would
 * see, and hands it to a grammar.
 */
const sources: Array<[string, string]> = [
  ['terrain vertex', m.vertexShader],
  ['terrain fragment', m.fragmentShader],
];

/*
 * The sky, which is a hand-written shader and had never been parsed either.
 *
 * It is also the file where a backtick in a GLSL comment ends the TypeScript
 * template literal it lives in — which has now happened three times in this
 * project, and is a syntax error the compiler catches only because the *rest*
 * of the shader then reads as broken JavaScript. Parsing the GLSL is the check
 * that catches it as what it is.
 */
{
  const sky = new Sky(createLightingState());
  const mat = (sky as unknown as { mesh: { material: ShaderMaterial } }).mesh.material;
  sources.push(['sky vertex', mat.vertexShader]);
  sources.push(['sky fragment', mat.fragmentShader]);
}
/*
 * The gate's field, which is hand-written GLSL in the same shape the sky is —
 * a template literal nothing but a driver ever reads.
 */
sources.push(...GATE_SHADERS);
/*
 * The farglass's amplifier, which is a full-screen pass and therefore the one
 * shader in the project a driver compiles only when somebody happens to raise
 * a particular tool. That is the worst possible place for a syntax error to
 * hide, so it goes through the grammar with everything else.
 */
/*
 * The glass's own composite, for the same reason as the amplifier below it:
 * both are full-screen passes a driver only ever compiles when somebody
 * happens to raise one particular tool.
 */
{
  const { LensComposite } = await import('../src/render/lens-composite');
  const lc = new LensComposite(4, 4);
  const mat = lc.pass.material as ShaderMaterial;
  sources.push(['lens composite vertex', mat.vertexShader]);
  sources.push(['lens composite fragment', mat.fragmentShader]);
}
{
  const { NightVision } = await import('../src/render/night-vision');
  const nv = new NightVision();
  const mat = nv.pass.material as ShaderMaterial;
  sources.push(['night vision vertex', mat.vertexShader]);
  sources.push(['night vision fragment', mat.fragmentShader]);
}
/*
 * The flood and the bow, which are hand-written GLSL in the same shape the sky
 * is — template literals nothing but a driver ever reads.
 */
const { Flood } = await import('../src/render/flood');
const { Rainbow } = await import('../src/render/rainbow');
sources.push(...Flood.shaders, ...Rainbow.shaders);

const basic = THREE.ShaderLib.basic;
for (const surface of Object.values(ToolSurface)) {
  if (typeof surface !== 'number' || surface === ToolSurface.Plain) continue;
  const mat = withToolSurface(new THREE.MeshBasicMaterial(), surface);
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: basic.vertexShader,
    fragmentShader: basic.fragmentShader,
  };
  mat.onBeforeCompile!(shader as never, null as never);
  sources.push([`${ToolSurface[surface]} fragment`, shader.fragmentShader]);
}

/*
 * Every surface must have an arm of its own in the branch chain.
 *
 * This is not a style point. The chain is a ladder of `uToolSurface < n.5`
 * tests ending in an `else`, so a surface added to the enum without one falls
 * into whichever arm happens to be last — and the last arm is Storm, which
 * *discards* wherever there is no arc. Adding `Crystal` and forgetting the
 * branch made the Flux Lance's entire housing invisible, and nothing else could
 * have caught it: the shader still compiled, still parsed, still ran, and the
 * enum still had the value in it.
 *
 * Counted off the generated source rather than the file, so it measures what a
 * driver would be handed.
 */
{
  const probe = withToolSurface(new THREE.MeshBasicMaterial(), ToolSurface.Alloy);
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: basic.vertexShader,
    fragmentShader: basic.fragmentShader,
  };
  probe.onBeforeCompile!(shader as never, null as never);
  const arms = (shader.fragmentShader.match(/uToolSurface < \d/g) ?? []).length + 1;
  const wanted = Object.values(ToolSurface).filter(
    (v) => typeof v === 'number' && v !== ToolSurface.Plain).length;
  if (arms === wanted) {
    console.log(`branch chain      ${arms} arms for ${wanted} surfaces`);
  } else {
    bad++;
    console.log(`branch chain      MISMATCH — ${arms} arms for ${wanted} surfaces;`
      + ' a surface with no arm of its own falls into the last one');
  }
}

/**
 * Words GLSL ES 1.00 keeps for itself.
 *
 * Reserved for future use, which means a driver must reject them — and three.js
 * compiles a ShaderMaterial as ES 1.00 unless told otherwise, so this is the
 * list that actually applies here.
 *
 * This exists because `float cast = ...` shipped. It parses perfectly, reads
 * perfectly, and kills the shader on the GPU — and a dead terrain shader is not
 * a dark world, it is an **invisible** one: every surface drawn through it
 * silently stops being drawn while the sky, the gates and the tool in your hand
 * carry on rendering from their own materials. That is a very confusing thing
 * to be looking at, and none of it appears in a parse tree.
 *
 * From the GLSL ES 1.00 specification, section 3.7.
 */
const RESERVED = new Set([
  'asm', 'class', 'union', 'enum', 'typedef', 'template', 'this', 'packed',
  'goto', 'switch', 'default', 'inline', 'noinline', 'volatile', 'public',
  'static', 'extern', 'external', 'interface', 'long', 'short', 'double',
  'half', 'fixed', 'unsigned', 'input', 'output',
  'hvec2', 'hvec3', 'hvec4', 'dvec2', 'dvec3', 'dvec4', 'fvec2', 'fvec3', 'fvec4',
  'sampler1D', 'sampler3D', 'sampler1DShadow', 'sampler2DShadow',
  'sampler2DRect', 'sampler3DRect', 'sampler2DRectShadow',
  'sizeof', 'cast', 'namespace', 'using',
]);

/** Strip comments and strings so a reserved word in prose is not a finding. */
function code(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
}

for (const [name, src] of sources) {
  try {
    parser.parse(src);
    console.log(`${name.padEnd(18)} parsed OK (${src.split('\n').length} lines)`);
  } catch (e) {
    bad++;
    console.log(`${name.padEnd(18)} FAILED — ${(e as Error).message.split('\n')[0]}`);
  }

  /*
   * Declarations only. A reserved word used as a *field* — `.length`, say — is
   * fine, and flagging every appearance would make this unusable.
   */
  const body = code(src);
  const found = new Set<string>();
  for (const m of body.matchAll(
    /\b(?:const\s+)?(?:lowp|mediump|highp\s+)?\b(?:float|int|bool|vec[234]|ivec[234]|bvec[234]|mat[234]|sampler2D|samplerCube|void)\s+([A-Za-z_]\w*)/g,
  )) {
    if (RESERVED.has(m[1])) found.add(m[1]);
  }
  if (found.size) {
    bad++;
    console.log(`${name.padEnd(18)} RESERVED — declares ${[...found].join(', ')};`
      + ' GLSL ES 1.00 keeps these, and the shader will not compile');
  }
}
process.exit(bad ? 1 : 0);
