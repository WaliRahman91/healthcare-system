/**
 * Every list answers in the same shape: { items: [...], total: 21 }.
 *
 * COUNT(*) OVER () writes the number of all matching rows into each row,
 * because LIMIT returns only one page of them.
 */
export function toPage(rows) {
  return { items: rows.map(({ total, ...row }) => row), total: rows[0]?.total ?? 0 };
}
