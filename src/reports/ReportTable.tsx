import React, { useMemo, useState } from "react";
import { ReportTableModel } from "./types";

const PAGE_SIZE = 12;

export const ReportTable: React.FC<{ table: ReportTableModel }> = ({ table }) => {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(table.rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const rows = useMemo(
    () => table.rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE),
    [table.rows, safePage]
  );
  const paginated = table.rows.length > PAGE_SIZE;

  return (
    <section className="card rpt-tbl">
      <h3>{table.title}</h3>
      <table>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${safePage}-${index}`}>
              {row.map((item, cellIndex) => (
                <td
                  key={`${safePage}-${index}-${cellIndex}`}
                  className={item.tone ?? ""}
                  colSpan={
                    cellIndex === row.length - 1 && row.length < table.columns.length
                      ? table.columns.length - row.length + 1
                      : 1
                  }
                >
                  {item.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {paginated && (
        <div className="rpt-pager">
          <button type="button" disabled={safePage === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
            Previous
          </button>
          <span className="num">
            {safePage + 1} / {pageCount}
          </span>
          <button
            type="button"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
          >
            Next
          </button>
        </div>
      )}
      {table.footnote && <p className="note">{table.footnote}</p>}
    </section>
  );
};
