// A CSV reader that splits cells the way the roadmap repo's graph generator
// does (Python's csv module, default dialect), so both read one matrix alike.

/**
 * The rows of a CSV text, each a list of cells. A quote opens a quoted cell only
 * at the start of a cell; inside one, two quotes are one quote and a line break
 * is part of the cell. An empty line gives no row.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let cellStarted = false;
  let quoted = false;
  let index = 0;

  const endCell = (): void => {
    row.push(cell);
    cell = '';
    cellStarted = false;
  };
  const endRow = (): void => {
    if (cellStarted || row.length > 0) {
      endCell();
      rows.push(row);
    }
    row = [];
  };

  while (index < text.length) {
    const char = text[index] as string;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && !cellStarted) {
      quoted = true;
      cellStarted = true;
    } else if (char === ',') {
      // A comma promises one more cell: endRow adds it, also when it is empty.
      endCell();
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      endRow();
    } else {
      cell += char;
      cellStarted = true;
    }
    index += 1;
  }
  endRow();
  return rows;
}
