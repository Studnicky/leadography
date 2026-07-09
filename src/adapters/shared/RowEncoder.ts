/**
 * RowEncoder — declarative column-spec builder for adapter `encode` methods.
 *
 * Every vendor adapter's `encode` maps a canonical record to a vendor-shaped
 * output row. Most columns are `String(record[key] ?? '')`; a minority need a
 * lookup-table or date-truncation transform. `RowEncoder.encode` takes the
 * column list as data so adapters declare their output shape instead of
 * hand-writing each line.
 *
 * @module
 */

export namespace RowEncoder {

  export type Column = {
    readonly header: string;
    readonly key?: string;
    readonly transform?: (raw: unknown, record: Readonly<Record<string, unknown>>) => string;
  };

  export const encode = (
    columns: readonly Column[],
    record: Readonly<Record<string, unknown>>
  ): Record<string, string> => {
    const row: Record<string, string> = {};
    for (const column of columns) {
      const raw = column.key === undefined ? undefined : record[column.key];
      row[column.header] = column.transform ? column.transform(raw, record) : String(raw ?? '');
    }
    return row;
  };

}
