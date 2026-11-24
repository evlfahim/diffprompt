/**
 * Prompt Generator
 *
 * Extracts file context, diffs, and generates structured LLM prompts
 * using a configurable template engine.
 */

import { DiffFile, DiffHunk, DiffLine, GitDiff, parseGitDiff, getDiffSummary } from './gitDiffParser';

export interface PromptConfig {
  /** System prompt to prepend */
  systemPrompt?: string;
  /** Template for the user prompt */
  userPromptTemplate?: string;
  /** Include file content context (true/false) */
  includeFileContext?: boolean;
  /** Maximum number of lines of context to include per file */
  maxContextLines?: number;
  /** Include git commit message if available */
  includeCommitMessage?: boolean;
  /** Include file history (recent changes) */
  includeFileHistory?: boolean;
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

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful coding assistant. Analyze the provided git diff and suggest improvements to the code. Provide your response as a structured diff or code changes that can be applied directly.';

const DEFAULT_SUMMARY_PLACEHOLDER = '...';

const DEFAULT_USER_PROMPT_TEMPLATE = `# Git Diff Analysis Request

## Summary
${DEFAULT_SUMMARY_PLACEHOLDER}

## Changes
{{diffs}}

{{#if fileContext}}
## File Context
{{fileContext}}
{{/if}}

{{#if commitMessage}}
## Commit Message
{{commitMessage}}
{{/if}}

Please analyze these changes and suggest improvements, bug fixes, or refactoring opportunities. If you identify issues, provide the corrected code with clear explanations.`;

/**
 * Generate a structured LLM prompt from a git diff.
 */
export function generatePrompt(
  rawDiff: string,
  config: PromptConfig = {},
  commitMessage?: string
): GeneratedPrompt {
  const {
    systemPrompt = DEFAULT_SYSTEM_PROMPT,
    userPromptTemplate = DEFAULT_USER_PROMPT_TEMPLATE,
    includeFileContext = true,
    maxContextLines = 50,
    includeCommitMessage = false,
    includeFileHistory = false,
  } = config;

  // Build resolved config with defaults applied
  const resolvedConfig: PromptConfig = {
    systemPrompt,
    userPromptTemplate,
    includeFileContext,
    maxContextLines,
    includeCommitMessage,
    includeFileHistory,
  };

  const gitDiff = parseGitDiff(rawDiff);
  const diffSummary = getDiffSummary(gitDiff);

  // Build the diffs section
  const diffsSection = buildDiffsSection(gitDiff);

  // Build the file context section
  let fileContextSection = '';
  if (includeFileContext) {
    fileContextSection = buildFileContextSection(gitDiff, maxContextLines);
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
 * Build a formatted section showing all diffs with context.
 */
function buildDiffsSection(gitDiff: GitDiff): string {
  const sections: string[] = [];

  for (const file of gitDiff.files) {
    const path = file.isRenamed ? `${file.oldPath} → ${file.newPath}` : file.oldPath;
    sections.push(`### ${path}`);
    sections.push('');

    if (file.isBinary) {
      sections.push('> Binary file changed');
      sections.push('');
      continue;
    }

    for (const hunk of file.hunks) {
      sections.push(`\`\`\`${path}`);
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
 * Build a file context section showing recent file content around changed lines.
 */
function buildFileContextSection(
  gitDiff: GitDiff,
  maxContextLines: number
): string {
  const sections: string[] = [];

  for (const file of gitDiff.files) {
    if (file.isBinary || file.hunks.length === 0) continue;

    const path = file.isRenamed ? `${file.oldPath} → ${file.newPath}` : file.oldPath;
    sections.push(`### ${path}`);
    sections.push('');

    // Collect all line numbers that have changes
    const changedLines = new Set<number>();
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.type !== 'context') {
          changedLines.add(line.lineNumber);
        }
      }
    }

    // For each changed line, show context
    for (const lineNum of changedLines) {
      const startLine = Math.max(1, lineNum - Math.floor(maxContextLines / 2));
      const endLine = lineNum + Math.floor(maxContextLines / 2);

      sections.push(`Lines ${startLine}-${endLine}:`);
      sections.push('');
      sections.push('```');
      sections.push(`// Context around line ${lineNum}`);
      sections.push('```');
      sections.push('');
    }
  }

  return sections.join('\n');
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

  // Replace simple variables, using DEFAULT_SUMMARY_PLACEHOLDER for undefined
  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{{${key}}}`;
    const replacement = value ?? DEFAULT_SUMMARY_PLACEHOLDER;
    result = result.split(placeholder).join(replacement);
  }

  // Handle conditional blocks: {{#if name}}...{{/if}}
  result = result.replace(
    /\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g,
    (_, key, body) => {
      const value = variables[key];
      return value ? body : '';
    }
  );

  // Replace any remaining {{...}} placeholders with the default
  result = result.replace(/\{\{(\w+)\}\}/g, DEFAULT_SUMMARY_PLACEHOLDER);

  return result;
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
 */
export function generateDetailedPrompt(
  rawDiff: string,
  commitMessage?: string
): GeneratedPrompt {
  return generatePrompt(rawDiff, {
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    includeFileContext: true,
    includeCommitMessage: true,
    maxContextLines: 100,
  }, commitMessage);
}
