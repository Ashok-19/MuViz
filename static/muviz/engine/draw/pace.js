// Pace: finds the rhythm that this computer can hold, and holds it. An even 30 pictures a second look calmer than 40 that stumble, so
// every picture stays for the same number of screen refreshes. If even 30 is too much, fewer points are drawn, but never below 70%.
const SHARES = [1, 0.85, 0.7], QUICKEST = 13, SLOWEST = 36;

export class Pace {
  constructor() { this.refresh = 17; this.seen = null; this.level = 0; this.again(); }
  /** Forget what was measured, for example because the window has a new size. */
  again() { this.gap = QUICKEST; this.last = null; this.times = []; }
  get share() { return SHARES[this.level]; }

  /** Learns how often the screen refreshes. Show it a few refreshes before the film begins, while there is nothing to draw. */
  watch(now) { if (this.seen !== null && now - this.seen > 3) this.refresh = Math.min(this.refresh, now - this.seen); this.seen = now; }
  /** Asked at every screen refresh. Milliseconds since the last picture if it is time for the next one, otherwise 0. */
  due(now) {
    this.watch(now);
    if (this.last === null) { this.last = now; return 1000 / 60; }
    const ms = now - this.last; if (ms < this.gap - this.refresh * 0.4) return 0;
    this.last = now; if (ms < 250) this.times.push(ms); if (this.times.length > 90) this.times.shift(); return ms;
  }
  /** Asked at a cut, where a change can't be seen. True if the picture needs its new size. */
  settle() {
    if (this.times.length < 24) return false;
    const sorted = [...this.times].sort((a, b) => a - b), at = (k) => sorted[Math.floor(sorted.length * k)], slow = at(0.9); this.times = [];
    if (slow > SLOWEST && this.level < SHARES.length - 1) { this.level++; this.gap = QUICKEST; return true; }
    // Nothing left to save: then a late picture now and then is better than a slower rhythm for all of them.
    this.gap = Math.max(this.gap, Math.round((slow > SLOWEST ? at(0.5) : slow) / this.refresh) * this.refresh); return false;
  }
}
