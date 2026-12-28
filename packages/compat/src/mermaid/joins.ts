/**
 * Which rows of two tables a connector joins, by their names (null: the
 * table as a whole). Mermaid has no way to say it, so it's in the label:
 * `customer_id → id`, or after what that says, `places (id → customer_id)`.
 */
export type JoinedRows = [from: string | null, to: string | null];

export function withRows(label: string | null, [from, to]: JoinedRows): string {
  const said = `${from ?? ''} → ${to ?? ''}`.trim();
  return label ? `${label} (${said})` : said;
}

/** What a label may say of rows: the ways to read it, for whoever knows the tables to pick one. */
export function readRows(text: string): Array<{ label: string | null; rows: JoinedRows }> {
  const tail = /^(.*?\S)\s*\((.*→.*)\)$/s.exec(text);
  return [[null, text], ...(tail ? [[tail[1], tail[2]]] : [])].flatMap(([label, said]) => {
    const names = said!.split('→').map((name) => name.trim() || null);
    if (names.length !== 2 || !(names[0] || names[1])) return [];
    return [{ label, rows: names as JoinedRows }];
  });
}
