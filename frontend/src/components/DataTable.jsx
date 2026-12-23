import { ChevronLeft, ChevronRight } from "lucide-react";

import { PAGE_SIZE } from "../hooks/useList.js";

/**
 * columns: [{ header, cell: (row) => content, align?: "right", className? }]
 * list:    the result of useList(). Pass "rows" instead for a plain table.
 */
export default function DataTable({ columns, rows, rowKey, list, empty = "Nothing to show yet." }) {
  const items = rows ?? list.rows;
  const firstLoad = list?.loading && items.length === 0;

  let message = null;
  if (list?.error) message = <span className="text-bad">{list.error}</span>;
  else if (firstLoad) message = "Loading...";
  else if (items.length === 0) message = list?.isFiltered ? "No results match your search." : empty;

  return (
    <div className="panel">
      <div className="relative overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-line bg-page/60 text-xs text-muted">
              {columns.map((column, index) => (
                <th
                  key={column.header || index}
                  scope="col"
                  className={`px-3 py-2 font-semibold whitespace-nowrap ${column.align === "right" ? "text-right" : ""}`}
                >
                  {column.header || <span className="sr-only">Actions</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!message &&
              items.map((row) => (
                <tr key={rowKey(row)} className="border-b border-line last:border-0 hover:bg-page/50">
                  {columns.map((column, index) => (
                    <td
                      key={column.header || index}
                      className={`px-3 py-2 align-top ${column.align === "right" ? "text-right tabular-nums" : ""} ${column.className ?? ""}`}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            {message && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-muted">
                  {message}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {list && list.total > PAGE_SIZE && <Pagination list={list} />}
    </div>
  );
}

function Pagination({ list }) {
  const { page, setPage, total } = list;
  const first = page * PAGE_SIZE + 1;
  const last = Math.min(total, first + PAGE_SIZE - 1);
  return (
    <div className="flex items-center justify-end gap-2 border-t border-line px-3 py-1.5 text-muted">
      <span className="tabular-nums">
        {first} to {last} of {total}
      </span>
      <button type="button" className="icon-button disabled:opacity-40" aria-label="Previous page"
        disabled={page === 0} onClick={() => setPage(page - 1)}>
        <ChevronLeft size={18} />
      </button>
      <button type="button" className="icon-button disabled:opacity-40" aria-label="Next page"
        disabled={last >= total} onClick={() => setPage(page + 1)}>
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
