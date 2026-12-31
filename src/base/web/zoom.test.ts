import { expect, it } from 'vitest';
import { doubleTapped, fitted, followed, WHOLE, zoomed, type Frame } from './zoom.ts';

// A photo of 3 to 4 in a frame of 200 × 400: 200 × 267 when all of it shows.
const size = { w: 200, h: 400 };
const tight: Frame = { frame: size, photo: fitted({ w: 900, h: 1200 }, size), loose: false };
const loose: Frame = { ...tight, loose: true };
const round = ({ scale, x, y }: typeof WHOLE) => [scale, Math.round(x) + 0, Math.round(y) + 0];

it('fits a photo in its frame, also before it has loaded', () => {
  expect(tight.photo.w).toBe(200);
  expect(Math.round(tight.photo.h)).toBe(267);
  expect(fitted({ w: 0, h: 0 }, size)).toEqual(size);
});

it('keeps what is under the fingers there while pinching', () => {
  const z = followed(WHOLE, [{ x: 40, y: 0 }, { x: 60, y: 0 }], [{ x: 20, y: 0 }, { x: 80, y: 0 }], tight);
  // The spot 50 to the right stays 50 to the right, at 3 times the size.
  expect(round(z)).toEqual([3, -100, 0]);
});

it('stays between all of the photo and 6 times its size, and inside its edges', () => {
  expect(zoomed(WHOLE, { at: { x: 0, y: 0 }, by: 100 }, tight).scale).toBe(6);
  expect(round(zoomed({ scale: 2, x: 100, y: 30 }, { at: { x: 0, y: 0 }, by: 0.1 }, tight))).toEqual([1, 0, 0]);
  expect(round(followed({ scale: 2, x: 0, y: 0 }, [{ x: 0, y: 0 }], [{ x: 500, y: 500 }], tight))).toEqual([2, 100, 67]);
});

it('goes past the edges when two are lined up, but not out of sight', () => {
  expect(round(followed(WHOLE, [{ x: 0, y: 0 }], [{ x: 30, y: -20 }], tight))).toEqual([1, 0, 0]);
  expect(round(followed(WHOLE, [{ x: 0, y: 0 }], [{ x: 30, y: -20 }], loose))).toEqual([1, 30, -20]);
  expect(round(followed(WHOLE, [{ x: 0, y: 0 }], [{ x: 900, y: 0 }], loose))).toEqual([1, 100, 0]);
});

it('goes closer with a double tap, and back with another', () => {
  const near = doubleTapped(WHOLE, { x: 40, y: 0 }, tight);
  expect(round(near)).toEqual([2.5, -60, 0]);
  expect(doubleTapped(near, { x: 0, y: 0 }, tight)).toEqual(WHOLE);
});
