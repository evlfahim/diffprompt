/**
 * Local LLM Client
 *
 * Wrapper for executing prompts via Ollama or llama.cpp without external APIs.
 * Supports streaming and non-streaming responses, retry logic, and backend abstraction.
 */

// ─── Error Types ────────────────────────────────────────────────────────────────

export class LlmError extends Error {
  constructor(
    message: string,
    public readonly code: LlmErrorCode,
    public readonly statusCode?: number,
    public readonly retryable?: boolean
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

export type LlmErrorCode =
  | 'CONNECTION_REFUSED'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'MODEL_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

// ─── Response Types ─────────────────────────────────────────────────────────────

export interface LlmResponse {
  /** The generated text response */
  text: string;
  /** Model that generated the response */
  model: string;
  /** Number of tokens in the prompt */
  promptTokens?: number;
  /** Number of tokens in the response */
  responseTokens?: number;
  /** Time taken to generate the response (ms) */
  latency: number;
  /** Whether the response was streamed */
  streamed: boolean;
  /** Raw response data (backend-specific) */
  raw?: Record<string, unknown>;
}

export interface LlmStreamChunk {
  /** Partial text from this chunk */
  text: string;
  /** Whether this is the final chunk */
  done: boolean;
  /** Optional metadata for the chunk */
  metadata?: Record<string, unknown>;
}

// ─── Configuration Types ────────────────────────────────────────────────────────

export type LlmBackend = 'ollama' | 'llama-cpp';

export interface LlmClientConfig {
  /** Base URL of the LLM instance */
  baseUrl: string;
  /** Model name to use */
  model: string;
  /** Maximum number of tokens to generate */
  maxTokens?: number;
  /** Temperature for sampling (0.0 - 2.0) */
  temperature?: number;
  /** Timeout for requests (ms) */
  timeout?: number;
  /** Backend to use */
  backend: LlmBackend;
  /** Maximum number of retry attempts for transient failures */
  maxRetries?: number;
  /** Base delay for exponential backoff (ms) */
  retryBaseDelay?: number;
  /** Ollama-specific: number of CPU threads to use */
  numThreads?: number;
  /** Ollama-specific: context window size */
  numCtx?: number;
  /** llama.cpp-specific: number of layers to offload to GPU */
  gpuLayers?: number;
  /** llama.cpp-specific: MMap file path */
  mmapPath?: string;
}

export interface LlmClientOptions {
  /** Backend to use */
  backend?: LlmBackend;
  /** Base URL of the LLM instance */
  baseUrl?: string;
  /** Model name to use */
  model?: string;
  /** Maximum number of tokens to generate */
  maxTokens?: number;
  /** Temperature for sampling (0.0 - 2.0) */
  temperature?: number;
  /** Timeout for requests (ms) */
  timeout?: number;
  /** Maximum number of retry attempts for transient failures */
  maxRetries?: number;
  /** Base delay for exponential backoff (ms) */
  retryBaseDelay?: number;
}

// ─── Default Configuration ──────────────────────────────────────────────────────

const DEFAULT_CONFIG: Partial<LlmClientConfig> = {
  baseUrl: 'http://localhost:11434',
  model: 'llama3',
  maxTokens: 4096,
  temperature: 0.7,
  timeout: 60000,
  backend: 'ollama',
  maxRetries: 3,
  retryBaseDelay: 1000,
  numThreads: 4,
  numCtx: 2048,
  gpuLayers: 0,
};

// ─── Backend Implementations ────────────────────────────────────────────────────

/**
 * Ollama API implementation.
 * Uses /api/generate for non-streaming and /api/chat for chat-style prompts.
 */
class OllamaBackend {
  private config: LlmClientConfig;

  constructor(config: LlmClientConfig) {
    this.config = config;
  }

  /**
   * Build the request body for a non-streaming generate call.
   */
  private buildGenerateBody(prompt: string, systemPrompt?: string): Record<string, unknown> {
    return {
      model: this.config.model,
      prompt,
      system: systemPrompt,
      stream: false,
      options: {
        num_predict: this.config.maxTokens,
        temperature: this.config.temperature,
        num_thread: this.config.numThreads,
        num_ctx: this.config.numCtx,
      },
    };
  }

  /**
   * Build the request body for a streaming generate call.
   */
  private buildGenerateStreamBody(prompt: string, systemPrompt?: string): Record<string, unknown> {
    return {
      model: this.config.model,
      prompt,
      system: systemPrompt,
      stream: true,
      options: {
        num_predict: this.config.maxTokens,
        temperature: this.config.temperature,
        num_thread: this.config.numThreads,
        num_ctx: this.config.numCtx,
      },
    };
  }

  /**
   * Execute a non-streaming request.
   */
  async generate(
    prompt: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): Promise<LlmResponse> {
    const startTime = Date.now();

    const body = this.buildGenerateBody(prompt, systemPrompt);

    const response = await fetchWithTimeout(
      `${this.config.baseUrl}/api/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      },
      this.config.timeout ?? 60000
    );

    if (!response.ok) {
      throw handleHttpError(response);
    }

    const data = await response.json() as {
      response: string;
      prompt_eval_count?: number;
      eval_count?: number;
      total_time?: number;
      model?: string;
    };

    const latency = Date.now() - startTime;

    return {
      text: data.response,
      model: data.model || this.config.model,
      promptTokens: data.prompt_eval_count,
      responseTokens: data.eval_count,
      latency,
      streamed: false,
      raw: data,
    };
  }

  /**
   * Execute a streaming request.
   */
  async *generateStream(
    prompt: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): AsyncGenerator<LlmStreamChunk, void, unknown> {
    const body = this.buildGenerateStreamBody(prompt, systemPrompt);

    const response = await fetchWithTimeout(
      `${this.config.baseUrl}/api/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      },
      this.config.timeout ?? 60000
    );

    if (!response.ok) {
      throw handleHttpError(response);
    }

    if (!response.body) {
      throw new LlmError('Response body is null', 'INVALID_RESPONSE');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        if (signal?.aborted) {
          yield { text: '', done: true };
          break;
        }

        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (signal?.aborted) {
            yield { text: '', done: true };
            break;
          }

          if (line.trim()) {
            try {
              const chunk = JSON.parse(line) as {
                response: string;
                done: boolean;
                model?: string;
                total_duration?: number;
                load_duration?: number;
                prompt_eval_count?: number;
                eval_count?: number;
              };
              yield {
                text: chunk.response,
                done: chunk.done,
                metadata: {
                  model: chunk.model,
                  totalDuration: chunk.total_duration,
                  loadDuration: chunk.load_duration,
                  promptEvalCount: chunk.prompt_eval_count,
                  evalCount: chunk.eval_count,
                },
              };
            } catch {
              // Skip malformed JSON lines
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Check if the Ollama instance is available.
   */
  async isAvailable(): Promise<boolean> {
    try {
      const response = await fetchWithTimeout(
        `${this.config.baseUrl}/api/tags`,
        { method: 'GET' },
        this.config.timeout ?? 60000
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * List available models.
   */
  async listModels(): Promise<string[]> {
    const response = await fetchWithTimeout(
      `${this.config.baseUrl}/api/tags`,
      { method: 'GET' },
      this.config.timeout ?? 60000
    );

    if (!response.ok) {
      return [];
    }

    const data = await response.json() as {
      models: Array<{ name: string; model: string; digest: string }>;
    };

    return data.models.map((m) => m.name);
  }
}

/**
 * llama.cpp server API implementation.
 * Uses /completion endpoint with the llama.cpp server format.
 */
class LlamaCppBackend {
  private config: LlmClientConfig;

  constructor(config: LlmClientConfig) {
    this.config = config;
  }

  /**
   * Build the request body for a non-streaming completion call.
   */
  private buildCompletionBody(prompt: string, systemPrompt?: string): Record<string, unknown> {
    const body: Record<string, unknown> = {
      prompt,
      n_predict: this.config.maxTokens,
      temperature: this.config.temperature,
      stop: ['</s>', '<|end|>'],
      cache: true,
      logit_bias: {},
    };

    if (systemPrompt) {
      body.prompt = `${systemPrompt}\n\n${prompt}`;
    }

    if (this.config.gpuLayers !== undefined && this.config.gpuLayers > 0) {
      body.n_gpu_layers = this.config.gpuLayers;
    }

    return body;
  }

  /**
   * Build the request body for a streaming completion call.
   */
  private buildCompletionStreamBody(
    prompt: string,
    systemPrompt?: string
  ): Record<string, unknown> {
    const body = this.buildCompletionBody(prompt, systemPrompt);
    body.stream = true;
    return body;
  }

  /**
   * Execute a non-streaming request.
   */
  async generate(
    prompt: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): Promise<LlmResponse> {
    const startTime = Date.now();

    const body = this.buildCompletionBody(prompt, systemPrompt);

    const response = await fetchWithTimeout(
      `${this.config.baseUrl}/completion`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      },
      this.config.timeout ?? 60000
    );

    if (!response.ok) {
      throw handleHttpError(response);
    }

    const data = await response.json() as {
      content: string;
      model?: string;
      prompt_tokens?: number;
      tokens_predicted?: number;
      total_time_ms?: number;
      timed_out?: boolean;
    };

    const latency = Date.now() - startTime;

    return {
      text: data.content,
      model: data.model || this.config.model,
      promptTokens: data.prompt_tokens,
      responseTokens: data.tokens_predicted,
      latency,
      streamed: false,
      raw: data,
    };
  }

  /**
   * Execute a streaming request.
   */
  async *generateStream(
    prompt: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): AsyncGenerator<LlmStreamChunk, void, unknown> {
    const body = this.buildCompletionStreamBody(prompt, systemPrompt);

    const response = await fetchWithTimeout(
      `${this.config.baseUrl}/completion`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      },
      this.config.timeout ?? 60000
    );

    if (!response.ok) {
      throw handleHttpError(response);
    }

    if (!response.body) {
      throw new LlmError('Response body is null', 'INVALID_RESPONSE');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        if (signal?.aborted) {
          yield { text: '', done: true };
          break;
        }

        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (signal?.aborted) {
            yield { text: '', done: true };
            break;
          }

          if (line.trim()) {
            try {
              const chunk = JSON.parse(line) as {
                content?: string;
                stop?: boolean;
                generation_time_ms?: number;
                total_tokens?: number;
              };
              yield {
                text: chunk.content ?? '',
                done: !!chunk.stop,
                metadata: {
                  generationTimeMs: chunk.generation_time_ms,
                  totalTokens: chunk.total_tokens,
                },
              };
            } catch {
              // Skip malformed JSON lines
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Check if the llama.cpp server is available.
   */
  async isAvailable(): Promise<boolean> {
    try {
      const response = await fetchWithTimeout(
        `${this.config.baseUrl}/health`,
        { method: 'GET' },
        this.config.timeout ?? 60000
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * List available models (llama.cpp doesn't have a model list endpoint,
   * so we return the configured model name).
   */
  async listModels(): Promise<string[]> {
    return [this.config.model];
  }
}

// ─── HTTP Helpers ───────────────────────────────────────────────────────────────

/**
 * Handle HTTP errors and convert them to LlmError instances.
 */
function handleHttpError(response: Response): LlmError {
  const status = response.status;
  let code: LlmErrorCode = 'UNKNOWN';
  let retryable = false;

  if (status === 404) {
    code = 'MODEL_NOT_FOUND';
  } else if (status === 429) {
    code = 'RATE_LIMITED';
    retryable = true;
  } else if (status >= 500) {
    code = 'SERVER_ERROR';
    retryable = true;
  } else if (status === 408) {
    code = 'TIMEOUT';
    retryable = true;
  }

  return new LlmError(
    `HTTP ${status}: ${response.statusText}`,
    code,
    status,
    retryable
  );
}

/**
 * Fetch with a timeout and optional abort signal.
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit & { signal?: AbortSignal },
  timeout: number
): Promise<Response> {
  const controller = new AbortController();

  // Combine user-provided signal with our timeout signal
  const originalSignal = options.signal;
  if (originalSignal) {
    originalSignal.addEventListener('abort', () => controller.abort());
  }

  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } catch (error) {
    if (originalSignal?.aborted) {
      throw new LlmError('Request was aborted', 'TIMEOUT', undefined, false);
    }
    if (controller.signal.aborted) {
      throw new LlmError(`Request timed out after ${timeout}ms`, 'TIMEOUT', undefined, true);
    }
    const message = error instanceof Error ? error.message : String(error);
    if (/ECONNREFUSED|fetch failed|ENOTFOUND|ECONNRESET/i.test(message)) {
      throw new LlmError(`Connection refused: ${message}`, 'CONNECTION_REFUSED', undefined, true);
    }
    throw new LlmError(message, 'UNKNOWN', undefined, false);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Sleep for the given number of milliseconds.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── Main LlmClient Class ───────────────────────────────────────────────────────

/**
 * LLM Client for local models via Ollama or llama.cpp.
 *
 * Provides a unified interface for generating text from prompts,
 * with support for streaming, retries, and multiple backends.
 *
 * @example
 * ```typescript
 * // Using Ollama (default)
 * const client = new LlmClient({ model: 'llama3' });
 * const response = await client.generate('Explain quantum computing');
 *
 * // Using llama.cpp
 * const llamaClient = new LlmClient({
 *   model: 'my-model.gguf',
 *   baseUrl: 'http://localhost:8080',
 *   backend: 'llama-cpp',
 * });
 * ```
 */
export class LlmClient {
  private config: LlmClientConfig;
  private backend: OllamaBackend | LlamaCppBackend;

  constructor(config?: Partial<LlmClientConfig>) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
    } as LlmClientConfig;

    this.backend =
      this.config.backend === 'llama-cpp'
        ? new LlamaCppBackend(this.config)
        : new OllamaBackend(this.config);
  }

  /**
   * Execute a prompt and return the full response.
   * Retries on transient failures with exponential backoff.
   *
   * @param prompt - The prompt text to send to the model.
   * @param systemPrompt - Optional system prompt to prepend.
   * @param signal - Optional AbortSignal to cancel the request.
   * @returns The LLM response.
   */
  async generate(
    prompt: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): Promise<LlmResponse> {
    let lastError: Error | undefined;
    const maxRetries = this.config.maxRetries ?? 3;
    const baseDelay = this.config.retryBaseDelay ?? 1000;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        const delay = baseDelay * 2 ** (attempt - 1);
        await sleep(delay);
      }

      try {
        return await this.backend.generate(prompt, systemPrompt, signal);
      } catch (error) {
        lastError = error as Error;

        // Don't retry on non-retryable errors
        if (error instanceof LlmError && !error.retryable) {
          throw error;
        }

        // Check if the signal was aborted
        if (signal?.aborted) {
          throw new LlmError('Request was aborted', 'TIMEOUT', undefined, false);
        }
      }
    }

    throw lastError ?? new LlmError('Unknown error during generation', 'UNKNOWN');
  }

  /**
   * Execute a prompt and stream the response.
   * Returns an async generator that yields chunks as they arrive.
   *
   * @param prompt - The prompt text to send to the model.
   * @param systemPrompt - Optional system prompt to prepend.
   * @param signal - Optional AbortSignal to cancel the stream.
   * @returns An async generator yielding stream chunks.
   */
  async *generateStream(
    prompt: string,
    systemPrompt?: string,
    signal?: AbortSignal
  ): AsyncGenerator<LlmStreamChunk, void, unknown> {
    yield* this.backend.generateStream(prompt, systemPrompt, signal);
  }

  /**
   * Check if the LLM backend is available.
   *
   * @returns True if the backend is reachable and responding.
   */
  async isAvailable(): Promise<boolean> {
    return this.backend.isAvailable();
  }

  /**
   * List available models on the backend.
   *
   * @returns Array of model names.
   */
  async listModels(): Promise<string[]> {
    return this.backend.listModels();
  }

  /**
   * Update the client configuration.
   *
   * @param config - Partial configuration to merge with existing config.
   */
  updateConfig(config: Partial<LlmClientConfig>): void {
    this.config = { ...this.config, ...config };

    // Re-initialize backend if backend type changed
    const newBackend =
      config.backend === 'llama-cpp'
        ? new LlamaCppBackend(this.config)
        : new OllamaBackend(this.config);
    this.backend = newBackend;
  }

  /**
   * Get the current configuration.
   *
   * @returns A copy of the current configuration.
   */
  getConfig(): LlmClientConfig {
    return { ...this.config };
  }

  /**
   * Get the current backend type.
   */
  getBackend(): LlmBackend {
    return this.config.backend;
  }
}

// ─── Factory Functions ──────────────────────────────────────────────────────────

/**
 * Create a default LLM client instance.
 *
 * @param options - Partial configuration for the client.
 * @returns A new LlmClient instance.
 */
export function createLlmClient(options?: Partial<LlmClientConfig>): LlmClient {
  return new LlmClient(options);
}

/**
 * Create an Ollama client with the given configuration.
 *
 * @param options - Partial configuration for the client.
 * @returns A new LlmClient instance configured for Ollama.
 */
export function createOllamaClient(options?: Partial<LlmClientConfig>): LlmClient {
  return new LlmClient({ ...options, backend: 'ollama' });
}

/**
 * Create a llama.cpp client with the given configuration.
 *
 * @param options - Partial configuration for the client.
 * @returns A new LlmClient instance configured for llama.cpp.
 */
export function createLlamaCppClient(options?: Partial<LlmClientConfig>): LlmClient {
  return new LlmClient({ ...options, backend: 'llama-cpp' });
}
