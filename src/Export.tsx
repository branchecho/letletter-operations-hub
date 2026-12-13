import { safeCell } from "./operations";
type Row = Record<string, string | number>;
export function Export({ rows, name }: { rows: Row[]; name: string }) {
  async function save(format: string) {
    const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    const cells = [
      keys,
      ...rows.map((r) => keys.map((k) => safeCell(r[k] ?? ""))),
    ];
    const fileName = "LetLetter-demo-" + name + "." + format;
    if (format === "xlsx") {
      const { default: write } = await import("write-excel-file");
      await write(
        cells.map((row) =>
          row.map((value) =>
            typeof value === "number"
              ? { type: Number, value }
              : { type: String, value },
          ),
        ),
        { fileName },
      );
      return;
    }
    const blob = new Blob(
      [
        format === "json"
          ? JSON.stringify({ demo: true, rows }, null, 2)
          : "\ufeff" +
            cells
              .map((row) =>
                row
                  .map((v) => '"' + String(v).replaceAll('"', '""') + '"')
                  .join(","),
              )
              .join("\r\n"),
      ],
      {
        type: format === "json" ? "application/json" : "text/csv;charset=utf-8",
      },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <header>
      导出 · {name}
      {["xlsx", "csv", "json"].map((f) => (
        <button
          type="button"
          key={f}
          disabled={!rows.length}
          onClick={() => void save(f)}
        >
          {f === "xlsx" ? "Excel" : f.toUpperCase()}
        </button>
      ))}
    </header>
  );
}
