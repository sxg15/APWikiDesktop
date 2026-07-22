export function formatMultilineTextForMarkdown(value: string) {
  return value.replace(/\r\n?/g, "\n").replace(/\n/g, "  \n");
}
