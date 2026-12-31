// Pinching and dragging a photo. Points and distances are in pixels from the
// middle of the frame it is shown in.
export interface Point {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}
export interface Zoom extends Point {
  scale: number;
}
export interface Frame {
  frame: Size;
  /** The photo as it fits in the frame, before zooming. */
  photo: Size;
  /** Whether it may be moved past its edges, to line it up with another one. */
  loose: boolean;
}

export const WHOLE: Zoom = { scale: 1, x: 0, y: 0 };
const MOST = 6;
const DOUBLE_TAP = 2.5;

const within = (n: number, reach: number) => Math.min(Math.max(n, -reach), reach);

/** How large a photo is when all of it is shown. */
export function fitted(photo: Size, frame: Size): Size {
  if (!photo.w || !photo.h) return frame;
  const by = Math.min(frame.w / photo.w, frame.h / photo.h);
  return { w: photo.w * by, h: photo.h * by };
}

/** Larger or smaller by a factor, with what was at one point now at another. */
export function zoomed(z: Zoom, { at, to = at, by }: { at: Point; to?: Point; by: number }, { frame, photo, loose }: Frame): Zoom {
  const scale = Math.min(Math.max(z.scale * by, 1), MOST);
  const grown = scale / z.scale;
  // Loose, the middle of the frame still shows some of the photo.
  const reach = (shown: number, room: number) => (loose ? shown / 2 : Math.max(0, (shown - room) / 2));
  return {
    scale,
    x: within(to.x - (at.x - z.x) * grown, reach(photo.w * scale, frame.w)),
    y: within(to.y - (at.y - z.y) * grown, reach(photo.h * scale, frame.h)),
  };
}

const middle = ([a, b]: Point[]): Point => (b ? { x: (a!.x + b.x) / 2, y: (a!.y + b.y) / 2 } : a!);
const apart = ([a, b]: Point[]) => (b ? Math.hypot(a!.x - b.x, a!.y - b.y) : 1);

/** The photo follows one finger or two, given where they were and where they are now. */
export const followed = (z: Zoom, before: Point[], after: Point[], frame: Frame): Zoom =>
  zoomed(z, { at: middle(before), to: middle(after), by: apart(after) / Math.max(apart(before), 1) }, frame);

/** A double tap goes closer, or back to all of it. */
export const doubleTapped = (z: Zoom, at: Point, frame: Frame): Zoom => (z.scale > 1.05 ? WHOLE : zoomed(z, { at, by: DOUBLE_TAP }, frame));
