import { GENESIS } from './genesis';
import { ENOCH } from './watchers';
import type { Book, Figure } from './figure';

/**
 * The library: every book, and one roster across all of them.
 *
 * ## Characters cross books, because the books do
 *
 * Genesis 6 says the sons of God came in unto the daughters of men. The sons of
 * God are named in 1 Enoch and the daughters of men are the line of Cain in
 * Genesis — so the single most important scene in that chapter cannot be staged
 * from either file alone. The same will be true of every book added after this
 * one: Exodus needs Joseph, Hebrews needs Melchizedek, Jude needs the Watchers.
 *
 * So a book is a *source*, not a boundary. Each one declares who it introduces,
 * what its parts are called and how its citations are written, and this file
 * flattens the lot into one roster keyed by id. An id therefore means one person
 * everywhere: `azazel` is the same figure whether a scene of Genesis 6 or a
 * scene of Jude 6 asks for him, and neither has to know which file he came from.
 *
 * ## Adding a book
 *
 * Write the file, export a `Book`, and add it to `BOOKS`. Nothing else changes:
 * the roster lists it, the avatar registry resolves its names, scenes can direct
 * its people, and the check holds its citations to its own chapter count.
 */

export const BOOKS: Book[] = [GENESIS, ENOCH];

/** Everybody, in the order their books are listed. */
export const ROSTER: Figure[] = BOOKS.flatMap((b) => b.figures);

/**
 * One person per id, across the whole library.
 *
 * Built here rather than per book so that a collision between two books is a
 * thing that can be *detected* — see `castcheck`. Two books naming the same
 * person is expected and fine; two books meaning different people by one id is
 * a bug that would show up as the wrong character walking into a shot.
 */
export const figureById = new Map(ROSTER.map((f) => [f.id, f]));

/** Which book a figure came from, for a roster that shows its sources. */
export const bookOf = new Map<string, Book>(
  BOOKS.flatMap((b) => b.figures.map((f) => [f.id, b] as [string, Book])),
);

/** Every part of every book, in reading order, for grouping a list. */
export const PARTS: Array<{ book: Book; part: string }> =
  BOOKS.flatMap((b) => b.parts.map((part) => ({ book: b, part })));
