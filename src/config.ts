/**
 * Configuration system for DiffPrompt.
 *
 * Centralizes reading, validating, and resolving the `diffprompt.*`
 * VSCode configuration into a typed DiffPromptConfig object.
 */

import * as vscode from 'vscode';
import * as path from 'path';

export interface DiffPromptConfig {
  /** Model name passed to the LLM backend */
  model: string;
  /** System prompt override (empty string = use default) */
  systemPrompt: string;
  /** Custom storage path for the SQLite database (empty = global storage) */
  storagePath: string;
  /** Ollama base URL */
  ollamaUrl: string;
  /** llama.cpp base URL */
  llamaCppUrl: string;
  /** LLM backend */
  backend: 'ollama' | 'llama-cpp';
  /** Max tokens to generate */
  maxTokens: number;
  /** Sampling temperature */
  temperature: number;
  /** Include file content context in prompts */
  includeFileContext: boolean;
  /** Max context lines per change hunk */
  maxContextLines: number;
}

export const DEFAULT_CONFIG: DiffPromptConfig = {
  model: 'llama3',
  systemPrompt: '',
  storagePath: '',
  ollamaUrl: 'http://localhost:11434',
  llamaCppUrl: 'http://localhost:8080',
  backend: 'ollama',
  maxTokens: 2048,
  temperature: 0.7,
  includeFileContext: true,
  maxContextLines: 50,
};

export interface ConfigValidationIssue {
  key: string;
  message: string;
}

/** Validate a resolved config; returns a list of issues (empty = valid). */
export function validateConfig(cfg: DiffPromptConfig): ConfigValidationIssue[] {
  const issues: ConfigValidationIssue[] = [];
  if (!cfg.model || !cfg.model.trim()) {
    issues.push({ key: 'model', message: 'Model must not be empty.' });
  }
  if (cfg.backend !== 'ollama' && cfg.backend !== 'llama-cpp') {
    issues.push({ key: 'backend', message: `Unknown backend "${cfg.backend}".` });
  }
  for (const [key, url] of [['ollamaUrl', cfg.ollamaUrl], ['llamaCppUrl', cfg.llamaCppUrl]] as const) {
    try {
      new URL(url);
    } catch {
      issues.push({ key, message: `Invalid URL "${url}".` });
    }
  }
  if (!Number.isFinite(cfg.maxTokens) || cfg.maxTokens < 1 || cfg.maxTokens > 32768) {
    issues.push({ key: 'maxTokens', message: 'maxTokens must be between 1 and 32768.' });
  }
  if (!Number.isFinite(cfg.temperature) || cfg.temperature < 0 || cfg.temperature > 2) {
    issues.push({ key: 'temperature', message: 'temperature must be between 0 and 2.' });
  }
  if (!Number.isInteger(cfg.maxContextLines) || cfg.maxContextLines < 0 || cfg.maxContextLines > 500) {
    issues.push({ key: 'maxContextLines', message: 'maxContextLines must be an integer between 0 and 500.' });
  }
  return issues;
}

/** Read and validate the current configuration from VSCode settings. */
export function getConfig(): DiffPromptConfig {
  const cfg = vscode.workspace.getConfiguration('diffprompt');
  const raw = cfg.get<string>('backend');
  const resolved: DiffPromptConfig = {
    model: cfg.get<string>('model') ?? DEFAULT_CONFIG.model,
    systemPrompt: cfg.get<string>('systemPrompt') ?? DEFAULT_CONFIG.systemPrompt,
    storagePath: cfg.get<string>('storagePath') ?? DEFAULT_CONFIG.storagePath,
    ollamaUrl: cfg.get<string>('ollamaUrl') ?? DEFAULT_CONFIG.ollamaUrl,
    llamaCppUrl: cfg.get<string>('llamaCppUrl') ?? DEFAULT_CONFIG.llamaCppUrl,
    backend: raw === 'llama-cpp' ? 'llama-cpp' : 'ollama',
    maxTokens: cfg.get<number>('maxTokens') ?? DEFAULT_CONFIG.maxTokens,
    temperature: cfg.get<number>('temperature') ?? DEFAULT_CONFIG.temperature,
    includeFileContext: cfg.get<boolean>('includeFileContext') ?? DEFAULT_CONFIG.includeFileContext,
    maxContextLines: cfg.get<number>('maxContextLines') ?? DEFAULT_CONFIG.maxContextLines,
  };
  return resolved;
}

/**
 * Resolve the storage path for the tracker database.
 * Relative paths are resolved against the global storage directory.
 * Returns undefined when no storage location is available (in-memory fallback).
 */
export function resolveStoragePath(
  cfg: DiffPromptConfig,
  globalStorageUri: vscode.Uri | undefined
): string | undefined {
  if (cfg.storagePath) {
    const base = globalStorageUri?.fsPath ?? '';
    return path.isAbsolute(cfg.storagePath)
      ? cfg.storagePath
      : path.join(base, cfg.storagePath);
  }
  if (globalStorageUri) {
    return path.join(globalStorageUri.fsPath, 'diffprompt.db');
  }
  return undefined;
}
