/** Make leading/trailing whitespace visibly distinct so uncleaned labels never look like silent duplicates. */
export function formatVisibleWhitespace(value: string): string {
  return value.replace(/^ +| +$/g, (spaces) => "␣".repeat(spaces.length));
}

