export type DiffLine = {
  kind: "same" | "added" | "removed";
  text: string;
  oldLine?: number;
  newLine?: number;
};
/** Line-based LCS keeps context and line numbers stable in the small demo fixtures. */
export function diffLines(before: string, after: string): DiffLine[] {
  const old = before ? before.split("\n") : [],
    next = after ? after.split("\n") : [];
  const lengths = Array.from(
    { length: old.length + 1 },
    () => new Uint16Array(next.length + 1),
  );
  for (let i = old.length - 1; i >= 0; i--)
    for (let j = next.length - 1; j >= 0; j--)
      lengths[i][j] =
        old[i] === next[j]
          ? lengths[i + 1][j + 1] + 1
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  const result: DiffLine[] = [];
  let i = 0,
    j = 0;
  while (i < old.length || j < next.length) {
    if (i < old.length && j < next.length && old[i] === next[j]) {
      result.push({ kind: "same", text: old[i], oldLine: ++i, newLine: ++j });
    } else if (
      i < old.length &&
      (j === next.length || lengths[i + 1][j] >= lengths[i][j + 1])
    ) {
      result.push({ kind: "removed", text: old[i], oldLine: ++i });
    } else {
      result.push({ kind: "added", text: next[j], newLine: ++j });
    }
  }
  return result;
}
export function diffStats(files: { before: string; after: string }[]) {
  return files
    .flatMap((file) => diffLines(file.before, file.after))
    .reduce(
      (stats, line) => ({
        added: stats.added + Number(line.kind === "added"),
        removed: stats.removed + Number(line.kind === "removed"),
      }),
      { added: 0, removed: 0 },
    );
}
