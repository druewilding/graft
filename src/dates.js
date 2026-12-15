// Friendly dates for commits: "Today, 14:32", "Yesterday, 09:05" and
// "Friday, 16:40" for the last week, then "3 Dec, 11:15" for the rest of this
// year and "3 Dec 2025, 11:15" before that. Words, names and the order of day
// and month all follow the computer's language and region.

const formatters = new Map();

// Making a formatter is slow, and the history draws hundreds of dates
function formatter(locale, options) {
  const key = JSON.stringify([locale, options]);
  if (!formatters.has(key)) {
    formatters.set(
      key,
      options.relative ? new Intl.RelativeTimeFormat(locale, options) : new Intl.DateTimeFormat(locale, options)
    );
  }
  return formatters.get(key);
}

// Calendar days from one date to the other, counted at midnight so that the
// clocks changing doesn't make a day 23 or 25 hours long
function daysBetween(from, to) {
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((midnight(to) - midnight(from)) / 86_400_000);
}

const capitalise = (text) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

export function friendlyDate(date, { now = new Date(), long = false, locale = undefined } = {}) {
  const daysAgo = daysBetween(date, now);
  const month = long ? "long" : "short";
  let day;
  if (daysAgo === 0 || daysAgo === 1) {
    day = capitalise(formatter(locale, { relative: true, numeric: "auto" }).format(-daysAgo, "day"));
  } else if (daysAgo > 1 && daysAgo < 7) {
    day = formatter(locale, { weekday: "long" }).format(date);
  } else if (daysAgo > 0 && date.getFullYear() === now.getFullYear()) {
    day = formatter(locale, { day: "numeric", month }).format(date);
  } else {
    // Older, or made on a computer whose clock was ahead
    day = formatter(locale, { day: "numeric", month, year: "numeric" }).format(date);
  }
  return `${day}, ${formatter(locale, { timeStyle: "short" }).format(date)}`;
}

// The whole date, for a tooltip
export function fullDate(date, { locale = undefined } = {}) {
  return formatter(locale, { dateStyle: "full", timeStyle: "short" }).format(date);
}
