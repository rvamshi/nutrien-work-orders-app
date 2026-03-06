export function computeDiff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  const changedFields: string[] = [];
  const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of allKeys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changedFields.push(key);
    }
  }
  return changedFields;
}
