import type { MavisElement } from '@mavisdraw/types';

/** Elements without the groups that have only one of them: a group of one is no group. */
export function ungrouped(elements: MavisElement[]): MavisElement[] {
  const count = new Map<string, number>();
  for (const el of elements) {
    for (const group of el.groupIds) count.set(group, (count.get(group) ?? 0) + 1);
  }
  return elements.map((el) =>
    el.groupIds.some((g) => count.get(g) === 1)
      ? { ...el, groupIds: el.groupIds.filter((g) => count.get(g)! > 1) }
      : el,
  );
}
