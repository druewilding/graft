// A file's size for people: "512 bytes", "12.3 kB", "1.5 MB". It counts in
// thousands, as a Mac's Finder does, and the numbers and words follow the
// computer's language and region.

const UNITS = ["kilobyte", "megabyte", "gigabyte", "terabyte"];

export function fileSize(bytes, { locale = undefined } = {}) {
  if (bytes < 1000) {
    return new Intl.NumberFormat(locale, { style: "unit", unit: "byte", unitDisplay: "long" }).format(bytes);
  }
  let size = bytes;
  let unit = -1;
  // Rounding to three figures can reach the next unit up (999,999 bytes is
  // 1000 kB), so it's checked after rounding
  while (unit < UNITS.length - 1 && Number(size.toPrecision(3)) >= 1000) {
    size /= 1000;
    unit += 1;
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: UNITS[unit],
    unitDisplay: "short",
    maximumSignificantDigits: 3,
  }).format(size);
}
