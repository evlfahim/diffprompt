/**
 * Prompt/Response Tracker
 *
 * SQLite-based storage for prompt/response pairs linked to git hashes,
 * file paths, and timestamps.
 */

import { GeneratedPrompt } from './promptGenerator';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Database = require('better-sqlite3');

export interface StoredPromptResponse {
  id: string;
  gitHash: string;
  filePath: string;
  systemPrompt: string;
  userPrompt: string;
  fullPrompt: string;
  response: string;
  model: string;
  diffSummary: string;
  timestamp: string; // ISO 8601
  metadata: string | null; // JSON string, null if no metadata
}

export interface TrackerConfig {
  /** Path to the SQLite database file */
  dbPath?: string;
  /** Whether to use an in-memory database (for testing) */
  inMemory?: boolean;
}

/**
 * Tracker for storing and querying prompt/response pairs.
 */

function validateImportEntry(entry: any, index: number): StoredPromptResponse {
  const where = `entry at index ${index}`;
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error(`Invalid import ${where}: expected an object`);
  }
  const requiredStrings = ['id', 'gitHash', 'filePath', 'systemPrompt', 'userPrompt', 'fullPrompt', 'response', 'model', 'diffSummary', 'timestamp'] as const;
  for (const key of requiredStrings) {
    if (typeof entry[key] !== 'string') {
      throw new Error(`Invalid import ${where}: missing or non-string field "${key}"`);
    }
  }
  if (entry.metadata !== null && entry.metadata !== undefined && typeof entry.metadata !== 'string') {
    throw new Error(`Invalid import ${where}: "metadata" must be a string or null`);
  }
  if (Number.isNaN(Date.parse(entry.timestamp))) {
    throw new Error(`Invalid import ${where}: "timestamp" is not a valid date: ${entry.timestamp}`);
  }
  return {
    id: entry.id,
    gitHash: entry.gitHash,
    filePath: entry.filePath,
    systemPrompt: entry.systemPrompt,
    userPrompt: entry.userPrompt,
    fullPrompt: entry.fullPrompt,
    response: entry.response,
    model: entry.model,
    diffSummary: entry.diffSummary,
    timestamp: entry.timestamp,
    metadata: entry.metadata ?? null,
  };
}

export class PromptTracker {
  private db: ReturnType<typeof Database>;
  private initialized = false;

  constructor(config?: TrackerConfig) {
    const dbPath = config?.inMemory
      ? ':memory:'
      : config?.dbPath || ':memory:';

    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
  }

  /**
   * Initialize the database schema.
   */
  initialize(): void {
    if (this.initialized) return;

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS prompt_responses (
        id TEXT PRIMARY KEY,
        git_hash TEXT NOT NULL,
        file_path TEXT NOT NULL,
        system_prompt TEXT NOT NULL,
        user_prompt TEXT NOT NULL,
        full_prompt TEXT NOT NULL,
        response TEXT NOT NULL,
        model TEXT NOT NULL DEFAULT 'unknown',
        diff_summary TEXT,
        timestamp TEXT NOT NULL,
        metadata TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_prompt_responses_git_hash
        ON prompt_responses(git_hash);

      CREATE INDEX IF NOT EXISTS idx_prompt_responses_file_path
        ON prompt_responses(file_path);

      CREATE INDEX IF NOT EXISTS idx_prompt_responses_timestamp
        ON prompt_responses(timestamp);

      CREATE INDEX IF NOT EXISTS idx_prompt_responses_model
        ON prompt_responses(model);
    `);

    this.initialized = true;
  }

  /**
   * Store a prompt/response pair.
   */
  store(
    prompt: GeneratedPrompt,
    response: string,
    gitHash: string,
    filePath: string,
    model: string,
    metadata?: Record<string, unknown>
  ): StoredPromptResponse {
    this.initialize();

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      INSERT INTO prompt_responses (
        id, git_hash, file_path, system_prompt, user_prompt,
        full_prompt, response, model, diff_summary, timestamp, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      gitHash,
      filePath,
      prompt.systemPrompt,
      prompt.userPrompt,
      prompt.prompt,
      response,
      model,
      prompt.diffSummary,
      now,
      metadata ? JSON.stringify(metadata) : null
    );

    return {
      id,
      gitHash,
      filePath,
      systemPrompt: prompt.systemPrompt,
      userPrompt: prompt.userPrompt,
      fullPrompt: prompt.prompt,
      response,
      model,
      diffSummary: prompt.diffSummary,
      timestamp: now,
      metadata: metadata ? JSON.stringify(metadata) : null,
    };
  }

  /**
   * Store a prompt without a response (pending).
   */
  storePending(
    prompt: GeneratedPrompt,
    gitHash: string,
    filePath: string,
    metadata?: Record<string, unknown>
  ): StoredPromptResponse {
    this.initialize();

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      INSERT INTO prompt_responses (
        id, git_hash, file_path, system_prompt, user_prompt,
        full_prompt, response, model, diff_summary, timestamp, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, '', 'pending', ?, ?, ?)
    `);

    stmt.run(
      id,
      gitHash,
      filePath,
      prompt.systemPrompt,
      prompt.userPrompt,
      prompt.prompt,
      prompt.diffSummary,
      now,
      metadata ? JSON.stringify(metadata) : null
    );

    return {
      id,
      gitHash,
      filePath,
      systemPrompt: prompt.systemPrompt,
      userPrompt: prompt.userPrompt,
      fullPrompt: prompt.prompt,
      response: '',
      model: 'pending',
      diffSummary: prompt.diffSummary,
      timestamp: now,
      metadata: metadata ? JSON.stringify(metadata) : null,
    };
  }

  /**
   * Update a stored response.
   */
  updateResponse(id: string, response: string, model: string): void {
    this.initialize();

    const stmt = this.db.prepare(`
      UPDATE prompt_responses
      SET response = ?, model = ?
      WHERE id = ?
    `);

    stmt.run(response, model, id);
  }

  /**
   * Get a stored prompt/response by ID.
   */
  getById(id: string): StoredPromptResponse | null {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT id, git_hash as gitHash, file_path as filePath,
        system_prompt as systemPrompt, user_prompt as userPrompt,
        full_prompt as fullPrompt, response, model,
        diff_summary as diffSummary, timestamp, metadata
      FROM prompt_responses WHERE id = ?
    `);

    const row = stmt.get(id);
    if (!row) return null;
    return row as StoredPromptResponse;
  }

  /**
   * Get all stored prompt/response pairs.
   */
  getAll(): StoredPromptResponse[] {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT id, git_hash as gitHash, file_path as filePath,
        system_prompt as systemPrompt, user_prompt as userPrompt,
        full_prompt as fullPrompt, response, model,
        diff_summary as diffSummary, timestamp, metadata
      FROM prompt_responses ORDER BY timestamp DESC
    `);

    return stmt.all() as StoredPromptResponse[];
  }

  /**
   * Get prompt/response pairs filtered by git hash.
   */
  getByGitHash(gitHash: string): StoredPromptResponse[] {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT id, git_hash as gitHash, file_path as filePath,
        system_prompt as systemPrompt, user_prompt as userPrompt,
        full_prompt as fullPrompt, response, model,
        diff_summary as diffSummary, timestamp, metadata
      FROM prompt_responses WHERE git_hash = ?
      ORDER BY timestamp DESC
    `);

    return stmt.all(gitHash) as StoredPromptResponse[];
  }

  /**
   * Get prompt/response pairs filtered by file path.
   */
  getByFilePath(filePath: string): StoredPromptResponse[] {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT id, git_hash as gitHash, file_path as filePath,
        system_prompt as systemPrompt, user_prompt as userPrompt,
        full_prompt as fullPrompt, response, model,
        diff_summary as diffSummary, timestamp, metadata
      FROM prompt_responses WHERE file_path = ?
      ORDER BY timestamp DESC
    `);

    return stmt.all(filePath) as StoredPromptResponse[];
  }

  /**
   * Get prompt/response pairs filtered by model.
   */
  getByModel(model: string): StoredPromptResponse[] {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT id, git_hash as gitHash, file_path as filePath,
        system_prompt as systemPrompt, user_prompt as userPrompt,
        full_prompt as fullPrompt, response, model,
        diff_summary as diffSummary, timestamp, metadata
      FROM prompt_responses WHERE model = ?
      ORDER BY timestamp DESC
    `);

    return stmt.all(model) as StoredPromptResponse[];
  }

  /**
   * Get prompt/response pairs filtered by date range.
   */
  getByDateRange(
    startDate: string,
    endDate: string
  ): StoredPromptResponse[] {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT id, git_hash as gitHash, file_path as filePath,
        system_prompt as systemPrompt, user_prompt as userPrompt,
        full_prompt as fullPrompt, response, model,
        diff_summary as diffSummary, timestamp, metadata
      FROM prompt_responses
      WHERE timestamp >= ? AND timestamp <= ?
      ORDER BY timestamp DESC
    `);

    return stmt.all(startDate, endDate) as StoredPromptResponse[];
  }

  /**
   * Search prompt/response pairs by keyword in prompt or response.
   */
  search(keyword: string): StoredPromptResponse[] {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT id, git_hash as gitHash, file_path as filePath,
        system_prompt as systemPrompt, user_prompt as userPrompt,
        full_prompt as fullPrompt, response, model,
        diff_summary as diffSummary, timestamp, metadata
      FROM prompt_responses
      WHERE full_prompt LIKE ? OR response LIKE ?
      ORDER BY timestamp DESC
    `);

    const searchPattern = `%${keyword}%`;
    return stmt.all(searchPattern, searchPattern) as StoredPromptResponse[];
  }

  /**
   * Get the total count of stored pairs.
   */
  count(): number {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT COUNT(*) as count FROM prompt_responses
    `);

    const result = stmt.get() as { count: number };
    return result.count;
  }

  /**
   * Get the count of pairs for a specific git hash.
   */
  countByGitHash(gitHash: string): number {
    this.initialize();

    const stmt = this.db.prepare(`
      SELECT COUNT(*) as count FROM prompt_responses WHERE git_hash = ?
    `);

    const result = stmt.get(gitHash) as { count: number };
    return result.count;
  }

  /**
   * Delete a stored prompt/response by ID.
   */
  delete(id: string): boolean {
    this.initialize();

    const stmt = this.db.prepare(`
      DELETE FROM prompt_responses WHERE id = ?
    `);

    const result = stmt.run(id);
    return result.changes > 0;
  }

  /**
   * Delete all stored prompt/response pairs.
   */
  clear(): void {
    this.initialize();

    this.db.exec(`
      DELETE FROM prompt_responses
    `);
  }

  /**
   * Export all stored pairs as JSON.
   */
  exportAll(): StoredPromptResponse[] {
    return this.getAll();
  }

  /**
   * Import stored pairs from JSON.
   */
  importAll(entries: StoredPromptResponse[]): void {
    this.initialize();

    const validated = entries.map((entry, i) => validateImportEntry(entry, i));

    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO prompt_responses (
        id, git_hash, file_path, system_prompt, user_prompt,
        full_prompt, response, model, diff_summary, timestamp, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction((entries: StoredPromptResponse[]) => {
      for (const entry of entries) {
        stmt.run(
          entry.id,
          entry.gitHash,
          entry.filePath,
          entry.systemPrompt,
          entry.userPrompt,
          entry.fullPrompt,
          entry.response,
          entry.model,
          entry.diffSummary,
          entry.timestamp,
          entry.metadata
        );
      }
    });

    insertMany(validated);
  }

  /**
   * Close the database connection.
   */
  close(): void {
    this.db.close();
  }
}

/**
 * Create a default tracker instance.
 */
export function createTracker(config?: TrackerConfig): PromptTracker {
  return new PromptTracker(config);
}
