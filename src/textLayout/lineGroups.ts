export function splitLines(text: string) {
  return (text || ' ').split('\n').map((line) => line.trimEnd());
}

export function distributeEvenly<T>(items: T[], groups: number) {
  const actualGroups = Math.max(1, groups);
  const baseSize = Math.floor(items.length / actualGroups);
  const remainder = items.length % actualGroups;
  let offset = 0;

  return Array.from({ length: actualGroups }, (_, index) => {
    const size = baseSize + (index < remainder ? 1 : 0);
    const chunk = items.slice(offset, offset + size);
    offset += size;
    return chunk;
  });
}
