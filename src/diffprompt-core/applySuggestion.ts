/**
 * Apply Suggestion
 *
 * Parses AI responses into structured file edits, validates them,
 * and applies them to file contents. Pure logic — no VSCode dependency.
 */

import * as path from 'path';
import * as fs from 'fs';

export interface SuggestionEdit {
  /** Workspace-relative file path */
  path: string;
  /** Optional exact text to replace (if omitted, whole file is replaced) */
  oldText?: string;
  /** Replacement text */
  newText: string;
}

export interface ParsedSuggestion {
  edits: SuggestionEdit[];
  /** Raw response text */
  raw: string;
  /** Warnings encountered during parsing */
  warnings: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const FENCE_RE = /```([\w+-]*)\s*\n([\s\S]*?)```/g;
const PATH_HEADER_RE = /^\s*(?:FILE|File|path|Path|file)\s*[:=]\s*(.+?)\s*$/;
const PATH_COMMENT_RE = /^\s*(?:\/\/|#|\/\*|<!--)\s*(?:path|file)\s*[:=]\s*(.+?)\s*(?:\*\/|-->|$)/;

/**
 * Parse an AI response into structured edits.
 *
 * Supported formats:
 *  - Fenced code blocks, optionally preceded by a `FILE: path` header line
 *    or containing a `// path: ...` comment as the first line.
 *  - A single fenced block with no path uses `defaultPath`.
 */
export function parseSuggestion(response: string, defaultPath?: string): ParsedSuggestion {
  const warnings: string[] = [];
  const edits: SuggestionEdit[] = [];

  if (!response || !response.trim()) {
    return { edits, raw: response ?? '', warnings: ['Empty response'] };
  }

  let match: RegExpExecArray | null;
  FENCE_RE.lastIndex = 0;
  while ((match = FENCE_RE.exec(response)) !== null) {
    const lang = match[1];
    let body = match[2];
    // Strip trailing newline from fence content
    if (body.endsWith('\n')) body = body.slice(0, -1);

    // Look backwards for a FILE: header line before the fence
    const before = response.slice(Math.max(0, match.index - 500), match.index);
    const headerMatch = before.match(/(?:^|\n)\s*(?:FILE|File|path|Path|file)\s*[:=]\s*([^\n]+)\s*$/);
    let path = headerMatch ? headerMatch[1].trim() : undefined;

    // Or a path comment inside the block
    if (!path) {
      const firstLine = body.split('\n', 1)[0] ?? '';
      const commentMatch = firstLine.match(PATH_COMMENT_RE);
      if (commentMatch) {
        path = commentMatch[1].trim();
        // Remove the comment line from the body
        body = body.split('\n').slice(1).join('\n');
      }
    }

    if (!path) path = defaultPath;

    if (!path) {
      warnings.push('Skipped code block with no file path');
      continue;
    }

    // Strip a trailing newline-only difference; keep body as-is
    edits.push({ path, newText: body });
  }

  if (edits.length === 0) {
    // Fallback: if the response looks like a bare file (no fences), treat it as full-file content
    if (defaultPath && response.trim()) {
      edits.push({ path: defaultPath, newText: response });
      warnings.push('No fenced code blocks found; treated entire response as file content');
    } else {
      warnings.push('No code blocks found in response');
    }
  }

  return { edits, raw: response, warnings };
}

/**
 * Validate a parsed suggestion.
 *
 * Checks: non-empty edits, safe relative paths (no absolute paths, no
 * parent traversal), non-empty replacement content, and duplicate paths.
 */
export function validateSuggestion(
  parsed: ParsedSuggestion,
  opts: { existingFiles?: string[] } = {}
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [...parsed.warnings];

  if (parsed.edits.length === 0) {
    errors.push('No edits found in suggestion');
    return { valid: false, errors, warnings };
  }

  const seen = new Set<string>();
  for (const edit of parsed.edits) {
    if (!edit.path || !edit.path.trim()) {
      errors.push('Edit has empty path');
      continue;
    }
    const p = edit.path.trim();
    if (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p)) {
      errors.push(`Path must be relative: ${p}`);
    }
    if (p.split(/[\\/]/).includes('..')) {
      errors.push(`Path must not contain '..': ${p}`);
    }
    if (!edit.newText || !edit.newText.trim()) {
      errors.push(`Edit for ${p} has empty replacement content`);
    }
    if (seen.has(p)) {
      warnings.push(`Duplicate edit for ${p}`);
    }
    seen.add(p);

    if (opts.existingFiles && !opts.existingFiles.includes(p)) {
      warnings.push(`File does not exist in workspace: ${p}`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Apply a single edit to file content (pure function).
 * If oldText is provided, it must exist in content; otherwise the whole
 * content is replaced.
 */
export function applyEditToContent(content: string, edit: SuggestionEdit): string {
  if (edit.oldText !== undefined) {
    if (!content.includes(edit.oldText)) {
      throw new Error(`oldText not found in ${edit.path}`);
    }
    return content.replace(edit.oldText, edit.newText);
  }
  return edit.newText;
}

/**
 * Apply all edits to a map of file contents (pure function).
 * Returns a new map; throws on validation/application failure.
 */
export function applySuggestionToContents(
  contents: Record<string, string>,
  parsed: ParsedSuggestion
): Record<string, string> {
  const result: Record<string, string> = { ...contents };
  for (const edit of parsed.edits) {
    const current = contents[edit.path];
    if (current === undefined) {
      // New file: use newText directly
      result[edit.path] = edit.newText;
      continue;
    }
    result[edit.path] = applyEditToContent(current, edit);
  }
  return result;
}

/**
 * Resolve a workspace-relative path and guarantee it stays inside the workspace.
 * Throws an Error with a descriptive message if the path is absolute, contains
 * parent traversal, or resolves outside the workspace (including via symlinks).
 */
export function resolveWorkspacePath(workspace: string, relPath: string): string {
  if (!relPath || !relPath.trim()) {
    throw new Error('Edit has empty path');
  }
  const p = relPath.trim();
  if (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p)) {
    throw new Error(`Path must be relative: ${p}`);
  }
  if (p.split(/[\\/]/).includes('..')) {
    throw new Error(`Path must not contain '..': ${p}`);
  }
  const absWorkspace = path.resolve(workspace);
  let realWorkspace = absWorkspace;
  try {
    realWorkspace = fs.realpathSync(absWorkspace);
  } catch {
    // workspace may not exist yet; fall back to resolved path
  }
  const target = path.resolve(absWorkspace, p);
  // Check containment against both resolved and real workspace roots
  const inResolved = target === absWorkspace || target.startsWith(absWorkspace + path.sep);
  const inReal = target === realWorkspace || target.startsWith(realWorkspace + path.sep);
  if (!inResolved && !inReal) {
    throw new Error(`Path escapes workspace: ${p}`);
  }
  // If the target's parent exists, verify the real path also stays inside
  try {
    const parent = path.dirname(target);
    const realParent = fs.realpathSync(parent);
    if (realParent !== realWorkspace && !realParent.startsWith(realWorkspace + path.sep)) {
      throw new Error(`Path escapes workspace via symlink: ${p}`);
    }
  } catch (err: any) {
    if (err && err.message && err.message.startsWith('Path escapes')) throw err;
    // parent doesn't exist yet — containment already checked lexically
  }
  return target;
}
