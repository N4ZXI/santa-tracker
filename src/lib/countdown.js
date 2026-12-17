const pad2 = (value) => String(value).padStart(2, '0');

/** Split a positive time span into days, hours, minutes, and seconds. */
export function countdownParts(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/** Full countdown text with seconds, for example "07 d 05 h 12 min 03 s". */
export function formatCountdown(ms) {
  const { days, hours, minutes, seconds } = countdownParts(ms);
  return `${pad2(days)} d ${pad2(hours)} h ${pad2(minutes)} min ${pad2(seconds)} s`;
}

/** Short adaptive countdown text, for example "7 d 05 h" or "12 min 04 s". */
export function formatCountdownShort(ms) {
  const { days, hours, minutes, seconds } = countdownParts(ms);
  if (days > 0) return `${days} d ${pad2(hours)} h`;
  if (hours > 0) return `${hours} h ${pad2(minutes)} min`;
  return `${minutes} min ${pad2(seconds)} s`;
}
