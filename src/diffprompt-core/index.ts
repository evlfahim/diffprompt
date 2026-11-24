/**
 * DiffPrompt Core
 *
 * Core library for DiffPrompt: git diff parsing, prompt generation,
 * semantic diff, local LLM client, and prompt/response tracking.
 */

// Git Diff Parser
export {
  parseGitDiff,
  extractFileDiff,
  getDiffSummary,
  type DiffLine,
  type DiffHunk,
  type DiffFile,
  type GitDiff,
} from './gitDiffParser';

// Prompt Generator
export {
  generatePrompt,
  generateMinimalPrompt,
  generateDetailedPrompt,
  generatePromptFromWorkspace,
  generateStructuredPrompt,
  extractFileContext,
  readWorkspaceFile,
  type PromptConfig,
  type GeneratedPrompt,
  type FileContentMap,
} from './promptGenerator';

// Semantic Diff
export {
  computeSemanticDiff,
  describeSemanticDiff,
  computeEditDistance,
  type SemanticDiffResult,
} from './semanticDiff';

// LLM Client
export {
  LlmClient,
  LlmError,
  createLlmClient,
  createOllamaClient,
  createLlamaCppClient,
  type LlmResponse,
  type LlmStreamChunk,
  type LlmClientConfig,
  type LlmClientOptions,
  type LlmBackend,
  type LlmErrorCode,
} from './llmClient';

// Prompt Tracker
export {
  PromptTracker,
  createTracker,
  type StoredPromptResponse,
  type TrackerConfig,
} from './promptTracker';

// Apply Suggestion
export {
  parseSuggestion,
  validateSuggestion,
  applyEditToContent,
  applySuggestionToContents,
  resolveWorkspacePath,
  type SuggestionEdit,
  type ParsedSuggestion,
  type ValidationResult,
} from './applySuggestion';
