// Which files to show as pictures instead of as text

const TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  svg: "image/svg+xml",
};

export function imageType(path) {
  const extension = path.split(".").at(-1).toLowerCase();
  return path.includes(".") ? (TYPES[extension] ?? null) : null;
}
