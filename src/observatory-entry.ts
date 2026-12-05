import { watch, type ObservatoryOptions } from './observatory';

/**
 * The viewer, as a thing a page can mount.
 *
 * ## Why a global rather than a module import
 *
 * The Observatory is a Next.js page in a different repository, and this is a
 * Vite bundle of the game. A page cannot `import` across that line without
 * pulling the whole game into the site's build — thousands of lines of terrain,
 * physics and entity code that a dashboard has no use for at compile time.
 *
 * So it ships as a bundle the page loads and calls, the same way the game
 * itself is embedded. One function, and it is the only thing this file exports
 * to the world.
 */
declare global {
  interface Window {
    stoneObservatory?: (canvas: HTMLCanvasElement, opts: ObservatoryOptions) => unknown;
  }
}

window.stoneObservatory = (canvas, opts) => watch(canvas, opts);
