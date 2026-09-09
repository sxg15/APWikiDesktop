export type SplitDiffTone = "context" | "added" | "removed" | "modified";

export interface SplitDiffCell {
  lineNumber: number;
  text: string;
  tone: SplitDiffTone;
}

export interface SplitDiffRow {
  left?: SplitDiffCell;
  right?: SplitDiffCell;
}

export interface SplitDiffResult {
  rows: SplitDiffRow[];
  added: number;
  removed: number;
  modified: number;
  unchanged: number;
}

type LineMatch = [leftIndex: number, rightIndex: number];

export function jsonValueText(value: unknown) {
  return JSON.stringify(value ?? null, null, 2);
}

export function buildJsonSplitDiff(current: unknown, proposed: unknown) {
  return buildSplitLineDiff(jsonValueText(current), jsonValueText(proposed));
}

export function buildSplitLineDiff(current: string, proposed: string): SplitDiffResult {
  const leftLines = splitLines(current);
  const rightLines = splitLines(proposed);
  const matches: LineMatch[] = [];
  collectLineMatches(leftLines, 0, leftLines.length, rightLines, 0, rightLines.length, matches);

  const result: SplitDiffResult = {
    rows: [],
    added: 0,
    removed: 0,
    modified: 0,
    unchanged: 0,
  };
  let leftIndex = 0;
  let rightIndex = 0;

  for (const [matchedLeft, matchedRight] of matches) {
    appendChangedBlock(result, leftLines, leftIndex, matchedLeft, rightLines, rightIndex, matchedRight);
    result.rows.push({
      left: lineCell(matchedLeft, leftLines[matchedLeft], "context"),
      right: lineCell(matchedRight, rightLines[matchedRight], "context"),
    });
    result.unchanged += 1;
    leftIndex = matchedLeft + 1;
    rightIndex = matchedRight + 1;
  }

  appendChangedBlock(
    result,
    leftLines,
    leftIndex,
    leftLines.length,
    rightLines,
    rightIndex,
    rightLines.length,
  );
  return result;
}

function splitLines(value: string) {
  return value.replace(/\r\n/g, "\n").split("\n");
}

function lineCell(index: number, text: string, tone: SplitDiffTone): SplitDiffCell {
  return { lineNumber: index + 1, text, tone };
}

function appendChangedBlock(
  result: SplitDiffResult,
  leftLines: string[],
  leftStart: number,
  leftEnd: number,
  rightLines: string[],
  rightStart: number,
  rightEnd: number,
) {
  const leftCount = leftEnd - leftStart;
  const rightCount = rightEnd - rightStart;
  const paired = Math.min(leftCount, rightCount);
  const rowCount = Math.max(leftCount, rightCount);

  for (let offset = 0; offset < rowCount; offset += 1) {
    const hasLeft = offset < leftCount;
    const hasRight = offset < rightCount;
    const isModified = offset < paired;
    result.rows.push({
      left: hasLeft
        ? lineCell(
            leftStart + offset,
            leftLines[leftStart + offset],
            isModified ? "modified" : "removed",
          )
        : undefined,
      right: hasRight
        ? lineCell(
            rightStart + offset,
            rightLines[rightStart + offset],
            isModified ? "modified" : "added",
          )
        : undefined,
    });
  }

  result.modified += paired;
  result.removed += leftCount - paired;
  result.added += rightCount - paired;
}

function collectLineMatches(
  left: string[],
  leftStart: number,
  leftEnd: number,
  right: string[],
  rightStart: number,
  rightEnd: number,
  matches: LineMatch[],
) {
  if (leftStart >= leftEnd || rightStart >= rightEnd) return;
  if (leftEnd - leftStart === 1) {
    const match = right.indexOf(left[leftStart], rightStart);
    if (match >= rightStart && match < rightEnd) matches.push([leftStart, match]);
    return;
  }

  const leftMiddle = leftStart + Math.floor((leftEnd - leftStart) / 2);
  const prefix = lcsPrefixLengths(left, leftStart, leftMiddle, right, rightStart, rightEnd);
  const suffix = lcsSuffixLengths(left, leftMiddle, leftEnd, right, rightStart, rightEnd);
  let rightOffset = 0;
  let bestLength = -1;
  for (let offset = 0; offset <= rightEnd - rightStart; offset += 1) {
    const length = prefix[offset] + suffix[offset];
    if (length > bestLength) {
      bestLength = length;
      rightOffset = offset;
    }
  }
  const rightMiddle = rightStart + rightOffset;
  collectLineMatches(left, leftStart, leftMiddle, right, rightStart, rightMiddle, matches);
  collectLineMatches(left, leftMiddle, leftEnd, right, rightMiddle, rightEnd, matches);
}

function lcsPrefixLengths(
  left: string[],
  leftStart: number,
  leftEnd: number,
  right: string[],
  rightStart: number,
  rightEnd: number,
) {
  const rightLength = rightEnd - rightStart;
  let previous = new Uint32Array(rightLength + 1);
  for (let leftIndex = leftStart; leftIndex < leftEnd; leftIndex += 1) {
    const current = new Uint32Array(rightLength + 1);
    for (let offset = 1; offset <= rightLength; offset += 1) {
      current[offset] =
        left[leftIndex] === right[rightStart + offset - 1]
          ? previous[offset - 1] + 1
          : Math.max(previous[offset], current[offset - 1]);
    }
    previous = current;
  }
  return previous;
}

function lcsSuffixLengths(
  left: string[],
  leftStart: number,
  leftEnd: number,
  right: string[],
  rightStart: number,
  rightEnd: number,
) {
  const rightLength = rightEnd - rightStart;
  let previous = new Uint32Array(rightLength + 1);
  for (let leftIndex = leftEnd - 1; leftIndex >= leftStart; leftIndex -= 1) {
    const current = new Uint32Array(rightLength + 1);
    for (let offset = rightLength - 1; offset >= 0; offset -= 1) {
      current[offset] =
        left[leftIndex] === right[rightStart + offset]
          ? previous[offset + 1] + 1
          : Math.max(previous[offset], current[offset + 1]);
    }
    previous = current;
  }
  return previous;
}
