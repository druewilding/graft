// Selecting items in a list the way Finder and Explorer do: click for one,
// shift for a range from the anchor, ⌘ or Ctrl to add or remove one, and
// arrow keys to move (with shift to stretch the selection).
//
// A selection is { paths, anchor, cursor }: what's selected, where a shift
// range starts from, and the item the arrow keys move from (whose diff shows).
// `list` is every item's path, in order.

export const EMPTY = { paths: [], anchor: null, cursor: null };

export function single(path) {
  return { paths: [path], anchor: path, cursor: path };
}

function range(list, from, to) {
  const a = list.indexOf(from);
  const b = list.indexOf(to);
  if (a === -1 || b === -1) return [to];
  return list.slice(Math.min(a, b), Math.max(a, b) + 1);
}

export function click(selection, list, path, { shift = false, toggle = false } = {}) {
  if (shift && selection.anchor !== null && list.includes(selection.anchor)) {
    return { paths: range(list, selection.anchor, path), anchor: selection.anchor, cursor: path };
  }
  if (toggle) {
    const paths = selection.paths.includes(path)
      ? selection.paths.filter((p) => p !== path)
      : list.filter((p) => p === path || selection.paths.includes(p));
    return { paths, anchor: path, cursor: paths.includes(path) ? path : (paths.at(-1) ?? null) };
  }
  return single(path);
}

// Moves the cursor by one. Returns null when it would go off either end, so
// the caller can move into the next list instead.
export function move(selection, list, step, { shift = false } = {}) {
  if (list.length === 0) return null;
  const index = list.indexOf(selection.cursor);
  if (index === -1) return single(step > 0 ? list[0] : list.at(-1));
  const next = index + step;
  if (next < 0 || next >= list.length) return null;
  if (shift)
    return {
      paths: range(list, selection.anchor ?? list[index], list[next]),
      anchor: selection.anchor ?? list[index],
      cursor: list[next],
    };
  return single(list[next]);
}

export function all(list) {
  if (list.length === 0) return EMPTY;
  return { paths: [...list], anchor: list[0], cursor: list[0] };
}

// Once the selected items have gone (staged, say), selects the item that's now
// where the first of them was, so you can carry on down the list
export function afterRemoving(oldList, removed, newList) {
  if (newList.length === 0) return EMPTY;
  const first = Math.min(...removed.map((path) => oldList.indexOf(path)).filter((i) => i !== -1));
  const stillThere = oldList
    .slice(Number.isFinite(first) ? first : 0)
    .find((path) => newList.includes(path) && !removed.includes(path));
  return single(stillThere ?? newList.at(-1));
}

// Keeps what's still in the list
export function prune(selection, list) {
  const paths = selection.paths.filter((path) => list.includes(path));
  if (paths.length === 0) return EMPTY;
  return {
    paths,
    anchor: list.includes(selection.anchor) ? selection.anchor : paths[0],
    cursor: list.includes(selection.cursor) ? selection.cursor : paths[0],
  };
}
