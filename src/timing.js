// Work in presentation order, even when the file stores B frames in decode order.
export function presentationTimes(raw, duration) {
  const sorted = raw.filter(Number.isFinite).sort((a, b) => a - b);
  const pts = [];
  for (const t of sorted) {
    if (t < -0.0005 || t >= duration - 0.00001) continue;
    if (!pts.length || t - pts.at(-1) > 0.00001) pts.push(Math.max(0, t));
  }
  if (!pts.length || pts[0] > 0.5 || duration - pts.at(-1) > 1) return null;
  return pts;
}

export function constantTimes(duration, hz) {
  return Array.from({ length: Math.max(1, Math.ceil(duration * hz - 0.00001)) }, (_, i) => i / hz);
}

export function frameAt(times, t) {
  let lo = 0,
    hi = times.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= t + 0.000005) lo = mid;
    else hi = mid;
  }
  return lo;
}

// Seek inside the sample to avoid rounding down to the previous frame in WebKit.
export function seekTime(times, i, duration) {
  return times[i] + ((times[i + 1] ?? duration) - times[i]) * 0.35;
}

export function timecode(seconds, digits = 3) {
  const mult = 10 ** digits;
  const ticks = Math.round(seconds * mult);
  const minutes = Math.floor(ticks / (60 * mult));
  return (
    String(minutes).padStart(2, '0') +
    ':' +
    String(Math.floor(ticks / mult) % 60).padStart(2, '0') +
    (digits ? '.' + String(ticks % mult).padStart(digits, '0') : '')
  );
}
