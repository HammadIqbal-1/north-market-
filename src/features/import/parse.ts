/** Reads a spreadsheet/CSV/XML file into a header row plus data rows, all as text. Runs in the browser, so it works offline. */
export type Table = string[][];

export function parseCsv(text: string): Table {
  const rows: Table = [];
  let row: string[] = [], cell = "", quoted = false;
  const delim = (text.split("\n", 1)[0].match(/;/g)?.length ?? 0) > (text.split("\n", 1)[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}

/** Rows are the repeated elements (for example every <product>); columns are their attributes and child tags. */
export function parseXml(text: string): Table {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("This XML file could not be read.");
  let node: Element = doc.documentElement;
  while (node.children.length === 1 && node.children[0].children.length > 0) node = node.children[0];
  const records = [...node.children].map((el) => {
    const fields = new Map<string, string>();
    for (const a of el.attributes) fields.set(a.name, a.value);
    for (const c of el.children) fields.set(c.tagName, c.textContent ?? "");
    return fields;
  });
  const header = [...new Set(records.flatMap((r) => [...r.keys()]))];
  return [header, ...records.map((r) => header.map((h) => r.get(h) ?? ""))];
}

export async function parseFile(file: File): Promise<Table> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "csv") return parseCsv(await file.text());
  if (ext === "xml") return parseXml(await file.text());
  if (ext === "xlsx") {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file)).map((r) => r.map((v) => (v == null ? "" : String(v)))).filter((r) => r.some((v) => v.trim()));
  }
  throw new Error(`.${ext ?? "?"} files can't be imported yet. Use .xlsx, .csv or .xml.`);
}
