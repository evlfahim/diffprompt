/**
 * Semantic Diff Utility
 *
 * Uses diff-match-patch to compute character-level diffs between two strings,
 * enabling behavioral comparison of prompts and detection of semantic changes.
 */

import { diff_match_patch, DIFF_INSERT, DIFF_DELETE, DIFF_EQUAL } from 'diff-match-patch';

export interface SemanticDiffResult {
  /** The diff operations from diff-match-patch */
  diffs: Array<{ type: 'insert' | 'delete' | 'equal'; value: string }>;
  /** Number of characters inserted */
  insertions: number;
  /** Number of characters deleted */
  deletions: number;
  /** Similarity score between 0 (completely different) and 1 (identical) */
  similarity: number;
  /** Whether the diff is considered semantically significant */
  isSignificant: boolean;
  /** Threshold used for significance */
  significanceThreshold: number;
}

const dmp = new diff_match_patch();

/**
 * Compute a semantic diff between two strings.
 * Returns character-level operations along with a similarity score.
 */
export function computeSemanticDiff(
  oldText: string,
  newText: string,
  significanceThreshold: number = 0.1
): SemanticDiffResult {
  const diffs = dmp.diff_main(oldText, newText);
  dmp.diff_cleanupSemantic(diffs);

  let insertions = 0;
  let deletions = 0;
  let equalChars = 0;

  const formattedDiffs = diffs.map((d) => {
    const [type, value] = d;
    if (type === DIFF_INSERT) {
      insertions += value.length;
      return { type: 'insert' as const, value };
    }
    if (type === DIFF_DELETE) {
      deletions += value.length;
      return { type: 'delete' as const, value };
    }
    equalChars += value.length;
    return { type: 'equal' as const, value };
  });

  const totalLength = oldText.length + insertions;
  const similarity = totalLength > 0 ? equalChars / totalLength : 1;
  const isSignificant = 1 - similarity > significanceThreshold;

  return {
    diffs: formattedDiffs,
    insertions,
    deletions,
    similarity,
    isSignificant,
    significanceThreshold,
  };
}

/**
 * Compare two prompts semantically and return a human-readable summary.
 */
export function describeSemanticDiff(
  oldPrompt: string,
  newPrompt: string,
  significanceThreshold: number = 0.1
): string {
  const result = computeSemanticDiff(oldPrompt, newPrompt, significanceThreshold);

  const lines: string[] = [];
  lines.push(`Semantic Diff Summary`);
  lines.push(`====================`);
  lines.push(`Similarity: ${(result.similarity * 100).toFixed(1)}%`);
  lines.push(`Insertions: ${result.insertions} characters`);
  lines.push(`Deletions:  ${result.deletions} characters`);
  lines.push(`Significant: ${result.isSignificant ? 'Yes' : 'No'}`);
  lines.push(``);

  if (result.isSignificant) {
    lines.push(`Significant changes detected:`);
    lines.push(``);

    // Group consecutive insertions and deletions for readability
    let currentChange: { type: string; value: string } | null = null;
    for (const diff of result.diffs) {
      if (diff.type === 'equal') {
        if (currentChange) {
          lines.push(`  [${currentChange.type.toUpperCase()}] ${truncate(currentChange.value, 80)}`);
          currentChange = null;
        }
        continue;
      }
      if (!currentChange) {
        currentChange = { type: diff.type, value: diff.value };
      } else {
        currentChange.value += diff.value;
      }
    }
    if (currentChange) {
      lines.push(`  [${currentChange.type.toUpperCase()}] ${truncate(currentChange.value, 80)}`);
    }
  } else {
    lines.push(`No significant semantic changes detected.`);
  }

  return lines.join('\n');
}

/**
 * Compute a simple Levenshtein-based edit distance for quick comparisons.
 * Returns a value between 0 (identical) and 1 (completely different).
 */
export function computeEditDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return 1;

  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  const distance = matrix[b.length][a.length];
  return distance / Math.max(a.length, b.length);
}

/**
 * Truncate a string to a maximum length, adding ellipsis if truncated.
 */
function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str;
  return str.substring(0, maxLength - 3) + '...';
}
