/**
 * The regions of Cairn.
 *
 * Its own module, and the reason is a cycle rather than tidiness. `terrain`
 * needs `farming` for the ripeness of a wild crop, and `farming` needed
 * `terrain` for this enum — so the two imported each other, and which one won
 * came down to whichever happened to be reached first. That held for a long
 * time and then stopped holding the moment an unrelated import was added to
 * `terrain`, with `Biome` arriving as `undefined` at the top of `farming` and a
 * crash a long way from the change that caused it.
 *
 * A leaf module both can import breaks it for good. Nothing here imports
 * anything.
 */

export const enum Biome {
  AshenFlats = 0,
  LumenFields = 1,
  CrystalBasin = 2,
  VoidScar = 3,
  CryoShelf = 4,
  SpireRidge = 5,
}

export const BIOME_NAMES = [
  'Ashen Flats',
  'Lumen Fields',
  'Crystal Basin',
  'Void Scar',
  'Cryo Shelf',
  'Spire Ridge',
];
