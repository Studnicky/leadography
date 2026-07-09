export function sampleRecordId(record: Record<string, unknown>): string | null {
  const sourceFileId = typeof record['sourceFileId'] === 'string' ? record['sourceFileId'] : null;
  const sourceRowNumber = typeof record['sourceRowNumber'] === 'number' ? record['sourceRowNumber'] : null;
  if (sourceFileId === null || sourceRowNumber === null) {
    return null;
  }
  return `${sourceFileId}:${sourceRowNumber}`;
}
