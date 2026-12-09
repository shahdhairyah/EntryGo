// Shared, presentation-only experience helpers. Server admission remains authoritative.
export const MILESTONES = Object.freeze([100, 500, 1000]);
export function countdownParts(start, now = Date.now()) {
  if (!start) return null;
  const target = new Date(start).getTime();
  if (!Number.isFinite(target) || !Number.isFinite(now)) return null;
  const seconds = Math.max(0, Math.ceil((target - now) / 1000));
  return {started: target <= now, days: Math.floor(seconds / 86400), hours: Math.floor(seconds / 3600) % 24, minutes: Math.floor(seconds / 60) % 60, seconds: seconds % 60};
}
export function nextMilestone(previous, current) {
  if (!Number.isSafeInteger(previous) || previous < 0 || !Number.isSafeInteger(current) || current < previous) return null;
  return MILESTONES.filter(n => previous < n && n <= current).pop() || null;
}
export function observeMilestone(tracker, eventId, count) {
  if (!eventId || !Number.isSafeInteger(count) || count < 0) return null;
  const previous = tracker.get(eventId);
  tracker.set(eventId, Math.max(previous ?? count, count));
  return nextMilestone(previous, count);
}
export function celebrateMilestone(host, number) {
  if (!host || !number) return;
  host.replaceChildren();
  const box = document.createElement("div");
  box.className = "experience-celebration";
  const title = document.createElement("strong");
  title.textContent = number.toLocaleString() + " attendees checked in!";
  const sub = document.createElement("span");
  sub.textContent = "Admission milestone reached";
  box.append(title, sub);
  const confetti = document.createElement("div");
  confetti.className = "experience-confetti";
  confetti.setAttribute("aria-hidden","true");
  for (let i=0; i<18; i++) {
    const bit = document.createElement("i");
    bit.style.setProperty("--bit-x", (i*37%101)+"%");
    bit.style.setProperty("--bit-delay", (i%6)*45+"ms");
    bit.style.setProperty("--bit-rot", (i%2?1:-1)*(90+i*17)+"deg");
    bit.style.setProperty("--bit-color", ["#b8f579","#f4d58d","#7dd3fc"][i%3]);
    confetti.append(bit);
  }
  box.append(confetti);host.append(box);
  setTimeout(() => { if (box.isConnected) box.remove(); }, 4200);
}
