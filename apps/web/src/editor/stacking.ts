/**
 * New stacking values after a reorder, for the moved elements only: each
 * gets a value between its new neighbours (fractional, as Excalidraw and
 * tldraw do), so bringing one shape forward among 500 changes one shape,
 * not 500 (one small undo step, one small write to collaborators).
 *
 * `order` is the new bottom-to-top order; `current` the present values;
 * `moving` what was moved. Null when the values can't stay strictly
 * increasing (ties, or neighbours too close to fit between): renumber then.
 */
export function zIndexesFor(
  order: string[],
  current: Map<string, number>,
  moving: Set<string>,
): Map<string, number> | null {
  const result = new Map<string, number>();
  let i = 0;
  while (i < order.length) {
    if (!moving.has(order[i])) {
      i++;
      continue;
    }
    // A run of moved elements, between two that stay where they are
    let j = i;
    while (j < order.length && moving.has(order[j])) j++;
    const below = i > 0 ? current.get(order[i - 1]) : undefined;
    const above = j < order.length ? current.get(order[j]) : undefined;
    const count = j - i;
    for (let k = 0; k < count; k++) {
      let z: number;
      if (below === undefined && above === undefined) z = k;
      else if (below === undefined) z = above! - (count - k);
      else if (above === undefined) z = below + (k + 1);
      else z = below + ((above - below) * (k + 1)) / (count + 1);
      result.set(order[i + k], z);
    }
    i = j;
  }
  let last = -Infinity;
  for (const id of order) {
    const z = result.get(id) ?? current.get(id);
    if (z === undefined || !(z > last)) return null;
    last = z;
  }
  return result;
}
