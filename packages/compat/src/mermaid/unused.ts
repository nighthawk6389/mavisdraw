/**
 * Names nobody has taken yet: the second `queue` is `queue_2`. Goes on from
 * the last number a name got, so thousands of things called the same don't
 * each count up from 2 (which took seconds).
 */
export function unusedNames(taken: {
  has(name: string): boolean;
}): (name: string, base?: string) => string {
  const numbers = new Map<string, number>();
  return (name, base = name) => {
    if (!taken.has(name)) return name;
    let n = numbers.get(base) ?? 2;
    while (taken.has(`${base}_${n}`)) n++;
    numbers.set(base, n);
    return `${base}_${n}`;
  };
}
