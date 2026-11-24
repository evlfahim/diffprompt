/**
 * Prompt Generator
 *
 * Extracts file context, diffs, and generates structured LLM prompts
 * using a configurable template engine.
 */

import {
  DiffFile,
  DiffHunk,
  DiffLine,
  GitDiff,
  parseGitDiff,
  getDiffSummary,
} from './gitDiffParser';

export interface PromptConfig {
  /** System prompt to prepend */
  systemPrompt?: string;
  /** Template for the user prompt */
  userPromptTemplate?: string;
  /** Include file content context (true/false) */
  includeFileContext?: boolean;
  /** Maximum number of context lines to include around each change */
  maxContextLines?: number;
  /** Include git commit message if available */
  includeCommitMessage?: boolean;
  /** Include file history (recent changes) */
  includeFileHistory?: boolean;
  /** Language to use for syntax highlighting in code blocks */
  language?: string;
}

export interface GeneratedPrompt {
  /** The complete prompt text sent to the LLM */
  prompt: string;
  /** System prompt portion */
  systemPrompt: string;
  /** User prompt portion */
  userPrompt: string;
  /** The git diff that was used */
  gitDiff: GitDiff;
  /** Configuration used for generation */
  config: PromptConfig;
  /** Timestamp of generation */
  timestamp: Date;
  /** Summary of the diff */
  diffSummary: string;
}

/**
 * File content map: maps file paths to their full content.
 * Used to provide context around changed lines.
 */
export interface FileContentMap {
  [filePath: string]: string;
}

/**
 * Read file content from the filesystem given a workspace root and file path.
 *
 * @param workspaceRoot - Absolute path to the workspace root directory.
 * @param filePath - Relative file path within the workspace.
 * @returns The file content string, or empty string if the file cannot be read.
 */
export function readWorkspaceFile(
  workspaceRoot: string,
  filePath: string
): string {
  const fs = require('fs');
  const path = require('path');
  const fullPath = path.join(workspaceRoot, filePath);

  try {
    return fs.readFileSync(fullPath, 'utf-8');
  } catch {
    return '';
  }
}

/**
 * Extract file contents from the workspace for all files referenced in a git diff.
 *
 * Reads each file's content from the workspace filesystem and returns a map
 * of file paths to their full content, suitable for use in prompt generation.
 *
 * @param gitDiff - Parsed git diff object containing file metadata.
 * @param workspaceRoot - Absolute path to the workspace root directory.
 * @returns A FileContentMap mapping file paths to their content.
 */
export function extractFileContext(
  gitDiff: GitDiff,
  workspaceRoot: string
): FileContentMap {
  const fileContents: FileContentMap = {};

  for (const file of gitDiff.files) {
    if (file.isBinary) continue;

    // Try the new path first (current state of the file), fall back to old path
    const content = readWorkspaceFile(workspaceRoot, file.newPath)
      || readWorkspaceFile(workspaceRoot, file.oldPath);

    if (content) {
      fileContents[file.newPath] = content;
      if (file.isRenamed) {
        fileContents[file.oldPath] = content;
      }
    }
  }

  return fileContents;
}

/**
 * Extract file contents from the workspace for a specific file path.
 *
 * @param workspaceRoot - Absolute path to the workspace root directory.
 * @param filePath - Relative file path within the workspace.
 * @returns The file content string, or empty string if the file cannot be read.
 * @deprecated Use readWorkspaceFile instead.
 */
export function extractFileContextForPath(
  workspaceRoot: string,
  filePath: string
): string {
  return readWorkspaceFile(workspaceRoot, filePath);
}

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful coding assistant. Analyze the provided git diff and suggest improvements to the code. Provide your response as a structured diff or code changes that can be applied directly.';

const DEFAULT_SUMMARY_PLACEHOLDER = '...';

const DEFAULT_USER_PROMPT_TEMPLATE = `# Git Diff Analysis Request

## Summary
${DEFAULT_SUMMARY_PLACEHOLDER}

## Changes
{{diffs}}

{{#if includeFileContext}}
## File Context
{{fileContext}}
{{/if}}

{{#if includeCommitMessage}}
## Commit Message
{{commitMessage}}
{{/if}}

Please analyze these changes and suggest improvements, bug fixes, or refactoring opportunities. If you identify issues, provide the corrected code with clear explanations.`;

/**
 * Generate a structured LLM prompt from a git diff.
 *
 * @param rawDiff - Raw git diff output string
 * @param config - Configuration options for prompt generation
 * @param commitMessage - Optional git commit message to include
 * @param fileContents - Optional map of file paths to their full content for context
 */
export function generatePrompt(
  rawDiff: string,
  config: PromptConfig = {},
  commitMessage?: string,
  fileContents?: FileContentMap
): GeneratedPrompt {
  const {
    systemPrompt = DEFAULT_SYSTEM_PROMPT,
    userPromptTemplate = DEFAULT_USER_PROMPT_TEMPLATE,
    includeFileContext = true,
    maxContextLines = 50,
    includeCommitMessage = false,
    includeFileHistory = false,
    language = 'typescript',
  } = config;

  if (
    typeof maxContextLines !== 'number' ||
    !Number.isFinite(maxContextLines) ||
    Number.isNaN(maxContextLines) ||
    !Number.isInteger(maxContextLines) ||
    maxContextLines < 0
  ) {
    throw new Error(
      `maxContextLines must be a non-negative integer, got: ${maxContextLines}`
    );
  }

  // Build resolved config with defaults applied
  const resolvedConfig: PromptConfig = {
    systemPrompt,
    userPromptTemplate,
    includeFileContext,
    maxContextLines,
    includeCommitMessage,
    includeFileHistory,
    language,
  };

  const gitDiff = parseGitDiff(rawDiff);
  const diffSummary = getDiffSummary(gitDiff);

  // Build the diffs section
  const diffsSection = buildDiffsSection(gitDiff, language);

  // Build the file context section
  let fileContextSection = '';
  if (includeFileContext) {
    fileContextSection = buildFileContextSection(
      gitDiff,
      fileContents,
      maxContextLines
    );
  }

  // Build the commit message section
  let commitMessageSection = '';
  if (includeCommitMessage && commitMessage) {
    commitMessageSection = `## Commit Message\n${commitMessage}\n`;
  }

  // Render the user prompt template
  const userPrompt = renderTemplate(userPromptTemplate, {
    diffs: diffsSection,
    fileContext: fileContextSection,
    commitMessage: commitMessageSection,
    includeFileContext: includeFileContext ? 'true' : undefined,
    includeCommitMessage: includeCommitMessage ? 'true' : undefined,
  });

  const prompt = `${systemPrompt}\n\n---\n\n${userPrompt}`;

  return {
    prompt,
    systemPrompt,
    userPrompt,
    gitDiff,
    config: resolvedConfig,
    timestamp: new Date(),
    diffSummary,
  };
}

/**
 * Generate a structured LLM prompt from a git diff, automatically reading
 * file context from the workspace filesystem.
 *
 * This is a convenience wrapper around generatePrompt that calls extractFileContext
 * to populate file contents from disk.
 *
 * @param rawDiff - Raw git diff output string
 * @param workspaceRoot - Absolute path to the workspace root directory
 * @param config - Configuration options for prompt generation
 * @param commitMessage - Optional git commit message to include
 */
export function generatePromptFromWorkspace(
  rawDiff: string,
  workspaceRoot: string,
  config: PromptConfig = {},
  commitMessage?: string
): GeneratedPrompt {
  const gitDiff = parseGitDiff(rawDiff);
  const fileContents = extractFileContext(gitDiff, workspaceRoot);

  return generatePrompt(rawDiff, config, commitMessage, fileContents);
}

/**
 * Build a formatted section showing all diffs with context.
 */
function buildDiffsSection(
  gitDiff: GitDiff,
  language: string = 'typescript'
): string {
  const sections: string[] = [];

  for (const file of gitDiff.files) {
    const path = file.isRenamed
      ? `${file.oldPath} → ${file.newPath}`
      : file.oldPath;
    sections.push(`### ${path}`);
    sections.push('');

    if (file.isBinary) {
      sections.push('> Binary file changed');
      sections.push('');
      continue;
    }

    for (const hunk of file.hunks) {
      sections.push(`\`\`\`${language}`);
      sections.push(hunk.header);

      for (const line of hunk.lines) {
        if (line.type === 'added') {
          sections.push(`+ ${line.line}`);
        } else if (line.type === 'removed') {
          sections.push(`- ${line.line}`);
        } else {
          sections.push(`  ${line.line}`);
        }
      }

      sections.push('```');
      sections.push('');
    }
  }

  return sections.join('\n');
}

/**
 * Build a file context section showing file content around changed lines.
 * Uses the provided file content map to extract relevant context.
 */
function buildFileContextSection(
  gitDiff: GitDiff,
  fileContents: FileContentMap | undefined,
  maxContextLines: number
): string {
  const sections: string[] = [];

  for (const file of gitDiff.files) {
    if (file.isBinary || file.hunks.length === 0) continue;

    const path = file.isRenamed
      ? `${file.oldPath} → ${file.newPath}`
      : file.oldPath;

    // Try to get content for both old and new paths
    const content = fileContents
      ? fileContents[file.oldPath] ?? fileContents[file.newPath] ?? ''
      : '';

    if (!content) {
      sections.push(`### ${path}`);
      sections.push('');
      sections.push('> No file content available for context');
      sections.push('');
      continue;
    }

    const lines = content.split('\n');

    // Collect all line numbers that have changes (1-indexed)
    const changedLines = new Set<number>();
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.type !== 'context') {
          changedLines.add(line.lineNumber);
        }
      }
    }

    if (changedLines.size === 0) continue;

    sections.push(`### ${path}`);
    sections.push('');

    // Merge overlapping context ranges to avoid duplication
    const ranges = mergeRanges(
      Array.from(changedLines).map((lineNum) => {
        const start = Math.max(
          1,
          lineNum - Math.floor(maxContextLines / 2)
        );
        const end = Math.min(lines.length, lineNum + Math.floor(maxContextLines / 2));
        return { start, end };
      })
    );

    for (const range of ranges) {
      sections.push(`Lines ${range.start}-${range.end}:`);
      sections.push('');
      sections.push('```');

      for (let i = range.start - 1; i < range.end; i++) {
        const lineNum = i + 1;
        const lineContent = lines[i] ?? '';

        // Highlight changed lines
        if (changedLines.has(lineNum)) {
          sections.push(`> ${lineNum}: ${lineContent}`);
        } else {
          sections.push(`  ${lineNum}: ${lineContent}`);
        }
      }

      sections.push('```');
      sections.push('');
    }
  }

  return sections.join('\n');
}

/**
 * Merge overlapping or adjacent ranges.
 */
function mergeRanges(ranges: { start: number; end: number }[]): {
  start: number;
  end: number;
}[] {
  if (ranges.length === 0) return [];

  // Sort by start, then by end
  const sorted = ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: { start: number; end: number }[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    const current = sorted[i];

    if (current.start <= last.end + 1) {
      // Overlapping or adjacent — extend
      last.end = Math.max(last.end, current.end);
    } else {
      // Disjoint — add new range
      merged.push({ start: current.start, end: current.end });
    }
  }

  return merged;
}

/**
 * Simple template renderer that replaces {{variable}} placeholders.
 * Supports basic conditional blocks with {{#if name}}...{{/if}}.
 */
function renderTemplate(
  template: string,
  variables: Record<string, string | undefined>
): string {
  let result = template;

  // Handle conditional blocks first: {{#if name}}...{{/if}}
  result = result.replace(
    /\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g,
    (_, key, body) => {
      const value = variables[key];
      return value ? body : '';
    }
  );

  // Replace simple variables, using DEFAULT_SUMMARY_PLACEHOLDER for undefined
  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{{${key}}}`;
    const replacement = value ?? DEFAULT_SUMMARY_PLACEHOLDER;
    result = result.split(placeholder).join(replacement);
  }

  // Replace any remaining {{...}} placeholders with the default
  result = result.replace(/\{\{(\w+)\}\}/g, DEFAULT_SUMMARY_PLACEHOLDER);

  return result;
}

/**
 * Generate a structured LLM prompt from a git diff, file context, and config.
 *
 * This is the main public API for structured prompt generation. It combines
 * the raw diff, file context, and optional metadata (commit message, file history)
 * into a single structured prompt string using the local template engine.
 *
 * @param rawDiff - Raw git diff output string
 * @param fileContents - Map of file paths to their full content for context
 * @param config - Configuration options for prompt generation
 * @param commitMessage - Optional git commit message to include
 * @returns A GeneratedPrompt object with system prompt, user prompt, and metadata
 */
export function generateStructuredPrompt(
  rawDiff: string,
  fileContents: FileContentMap = {},
  config: PromptConfig = {},
  commitMessage?: string
): GeneratedPrompt {
  return generatePrompt(rawDiff, config, commitMessage, fileContents);
}

/**
 * Generate a minimal prompt with just the diff (no extra context).
 */
export function generateMinimalPrompt(rawDiff: string): GeneratedPrompt {
  return generatePrompt(rawDiff, {
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    includeFileContext: false,
    includeCommitMessage: false,
  });
}

/**
 * Generate a detailed prompt with full file context and history.
 *
 * @param rawDiff - Raw git diff output string
 * @param commitMessage - Optional git commit message
 * @param fileContents - Map of file paths to their full content
 */
export function generateDetailedPrompt(
  rawDiff: string,
  commitMessage?: string,
  fileContents?: FileContentMap
): GeneratedPrompt {
  return generatePrompt(
    rawDiff,
    {
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      includeFileContext: true,
      includeCommitMessage: true,
      maxContextLines: 100,
    },
    commitMessage,
    fileContents
  );
}
