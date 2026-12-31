// A photo over the whole screen, to pinch, drag and double-tap (SPEC §8.3).
// The app itself doesn't zoom.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { doubleTapped, fitted, followed, WHOLE, zoomed, type Frame, type Point, type Zoom } from '../../base/web/zoom.ts';

const TAP_MS = 300;
/** Further than this, a finger was dragged. */
const TAP_PX = 12;

export function PhotoViewer({ src, onClose }: { src: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState<Zoom>(WHOLE);
  const fingers = useRef(new Map<number, Point>());
  /** How far the first finger has moved since it came down. */
  const touch = useRef({ moved: 0, at: 0 });
  const lastTap = useRef<Point & { at: number }>({ x: 0, y: 0, at: 0 });
  useEffect(() => {
    dialog.current?.showModal();
    // Otherwise the button is marked, as if it were the thing to tap.
    dialog.current?.focus();
  }, []);

  const fromMiddle = ({ x, y }: Point): Point => {
    const box = area.current!.getBoundingClientRect();
    return { x: x - box.x - box.width / 2, y: y - box.y - box.height / 2 };
  };
  const change = (how: (z: Zoom, frame: Frame) => Zoom) => {
    const box = area.current!.getBoundingClientRect();
    const frame = { w: box.width, h: box.height };
    const size = { w: photo.current!.naturalWidth, h: photo.current!.naturalHeight };
    setZoom((z) => how(z, { frame, photo: fitted(size, frame), loose: false }));
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!fingers.current.size) touch.current = { moved: 0, at: e.timeStamp };
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const two = () => [...fingers.current.values()].slice(0, 2).map(fromMiddle);
    const before = two();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = two();
    touch.current.moved += Math.hypot(e.clientX - was.x, e.clientY - was.y);
    change((z, frame) => followed(z, before, after, frame));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return;
    if (touch.current.moved > TAP_PX || e.timeStamp - touch.current.at > TAP_MS) return;
    const { x, y, at } = lastTap.current;
    const again = e.timeStamp - at < TAP_MS && Math.hypot(e.clientX - x, e.clientY - y) < 3 * TAP_PX;
    lastTap.current = { x: e.clientX, y: e.clientY, at: again ? 0 : e.timeStamp };
    const spot = fromMiddle({ x: e.clientX, y: e.clientY });
    if (again) change((z, frame) => doubleTapped(z, spot, frame));
  };

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-label={t('detail.photo')}
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 outline-none"
    >
      <div className="flex h-full flex-col gap-3 pt-[env(safe-area-inset-top)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div
          ref={area}
          className="min-h-0 flex-1 touch-none overflow-hidden select-none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={(e) => void fingers.current.delete(e.pointerId)}
          onWheel={(e) => {
            const at = fromMiddle({ x: e.clientX, y: e.clientY });
            change((z, frame) => zoomed(z, { at, by: Math.exp(-e.deltaY / 300) }, frame));
          }}
        >
          <img
            ref={photo}
            src={src}
            alt={t('detail.photo')}
            draggable={false}
            className="size-full object-contain"
            style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}
          />
        </div>
        <div className="px-4">
          <Button size="lg" variant="secondary" className="w-full" onClick={() => dialog.current?.close()}>
            {t('detail.closePhoto')}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
