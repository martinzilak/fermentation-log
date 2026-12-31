// The clock of the server: a round every 5 minutes by the clock, so that a
// reminder for 9:00 leaves at 9:00.
const EVERY_MS = 5 * 60_000;
/** Past the full minute, as a timer may run a moment early. */
const MARGIN_MS = 500;

/** Runs a round now and then on the clock, never two at once. Returns a function that stops it. */
export function startScheduler(round: () => Promise<unknown>): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await round();
    } catch (err) {
      console.error('Scheduled round failed:', err);
    } finally {
      running = false;
    }
  };
  let timer: NodeJS.Timeout;
  const plan = () => {
    timer = setTimeout(() => {
      plan();
      void tick();
    }, EVERY_MS - (Date.now() % EVERY_MS) + MARGIN_MS);
    timer.unref();
  };
  plan();
  void tick();
  return () => clearTimeout(timer);
}
