/**
 * Git Diff Parser
 *
 * Parses raw git diff output into structured representations of file changes,
 * including added/removed lines, hunks, and file metadata.
 */

export interface DiffLine {
  type: 'added' | 'removed' | 'context';
  line: string;
  lineNumber: number;
}

export interface DiffHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  header: string;
  lines: DiffLine[];
}

export interface DiffFile {
  oldPath: string;
  newPath: string;
  isRenamed: boolean;
  isBinary: boolean;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
  rawContent: string;
}

export interface GitDiff {
  files: DiffFile[];
  totalAdditions: number;
  totalDeletions: number;
  rawDiff: string;
}

/**
 * Parse a raw git diff string into a structured GitDiff object.
 * Supports unified diff format as produced by `git diff` and `git diff --cached`.
 */
export function parseGitDiff(rawDiff: string): GitDiff {
  const lines = rawDiff.split('\n');
  const files: DiffFile[] = [];
  let currentFile: DiffFile | null = null;
  let currentHunk: DiffHunk | null = null;
  let lineCounter = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Detect file header: diff --git a/file b/file
    const fileHeaderMatch = line.match(
      /^diff --git a\/(.+?) b\/(.+?)$/
    );
    if (fileHeaderMatch) {
      // Save previous file
      if (currentFile && currentHunk) {
        currentFile.hunks.push(currentHunk);
        currentHunk = null;
      }
      if (currentFile) {
        files.push(currentFile);
      }

      const oldPath = fileHeaderMatch[1];
      const newPath = fileHeaderMatch[2];
      currentFile = {
        oldPath,
        newPath,
        isRenamed: oldPath !== newPath,
        isBinary: false,
        additions: 0,
        deletions: 0,
        hunks: [],
        rawContent: '',
      };
      lineCounter = 0;
      continue;
    }

    // Detect binary file
    if (line.startsWith('Binary files')) {
      if (currentFile) {
        currentFile.isBinary = true;
      }
      continue;
    }

    // Detect file mode changes (e.g., mode 100644 100755)
    if (line.startsWith('old mode') || line.startsWith('new mode') || line.startsWith('index')) {
      continue;
    }

    // Detect rename/copy info
    if (line.startsWith('rename from') || line.startsWith('rename to') || line.startsWith('copy from') || line.startsWith('copy to')) {
      continue;
    }

    // Detect diff header metadata (similarity index, etc.)
    if (line.startsWith('diff --git') === false && line.startsWith('---') === false && line.startsWith('+++') === false && line.startsWith('@@') === false && line.startsWith('diff --no-index') === false) {
      // Could be a diff header line like "diff --git a/file b/file"
      // Already handled above
    }

    // Detect --- a/file and +++ b/file headers
    if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      continue;
    }

    // Detect hunk header: @@ -oldStart,oldCount +newStart,newCount @@
    const hunkHeaderMatch = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (hunkHeaderMatch) {
      if (currentFile && currentHunk) {
        currentFile.hunks.push(currentHunk);
      }
      currentHunk = {
        oldStart: parseInt(hunkHeaderMatch[1], 10),
        oldCount: hunkHeaderMatch[2] ? parseInt(hunkHeaderMatch[2], 10) : 1,
        newStart: parseInt(hunkHeaderMatch[3], 10),
        newCount: hunkHeaderMatch[4] ? parseInt(hunkHeaderMatch[4], 10) : 1,
        header: line,
        lines: [],
      };
      lineCounter = 0;
      continue;
    }

    // Parse diff lines
    if (currentFile && currentHunk) {
      lineCounter++;
      let type: DiffLine['type'] = 'context';
      let content = line;

      if (line.startsWith('+')) {
        type = 'added';
        currentFile.additions++;
        content = line.substring(1);
      } else if (line.startsWith('-')) {
        type = 'removed';
        currentFile.deletions++;
        content = line.substring(1);
      } else if (line.startsWith(' ')) {
        type = 'context';
        content = line.substring(1);
      } else if (line.startsWith('\\')) {
        // End of file marker like "\ No newline at end of file"
        continue;
      }

      currentHunk.lines.push({
        type,
        line: content,
        lineNumber: lineCounter,
      });
    }
  }

  // Push the last file and hunk
  if (currentHunk && currentFile) {
    currentFile.hunks.push(currentHunk);
  }
  if (currentFile) {
    files.push(currentFile);
  }

  const totalAdditions = files.reduce((sum, f) => sum + f.additions, 0);
  const totalDeletions = files.reduce((sum, f) => sum + f.deletions, 0);

  return {
    files,
    totalAdditions,
    totalDeletions,
    rawDiff: rawDiff,
  };
}

/**
 * Get the diff for a single file from a git diff output.
 * Useful when you only want to process one file's changes.
 */
export function extractFileDiff(rawDiff: string, filePath: string): DiffFile | null {
  const gitDiff = parseGitDiff(rawDiff);
  return gitDiff.files.find(
    (f) => f.oldPath === filePath || f.newPath === filePath
  ) || null;
}

/**
 * Get a summary of changes across all files.
 */
export function getDiffSummary(gitDiff: GitDiff): string {
  const parts: string[] = [];
  for (const file of gitDiff.files) {
    const path = file.isRenamed ? `${file.oldPath} → ${file.newPath}` : file.oldPath;
    parts.push(
      `${path}: +${file.additions} -${file.deletions} (${file.hunks.length} hunk${file.hunks.length !== 1 ? 's' : ''})`
    );
  }
  return parts.join('\n');
}
