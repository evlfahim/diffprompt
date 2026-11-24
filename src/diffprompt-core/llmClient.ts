/**
 * Local LLM Client
 *
 * Wrapper for executing prompts via Ollama or llama.cpp without external APIs.
 * Supports streaming and non-streaming responses.
 */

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
}

export interface LlmStreamChunk {
  /** Partial text from this chunk */
  text: string;
  /** Whether this is the final chunk */
  done: boolean;
}

export interface LlmClientConfig {
  /** Base URL of the Ollama instance */
  baseUrl: string;
  /** Model name to use */
  model: string;
  /** Maximum number of tokens to generate */
  maxTokens?: number;
  /** Temperature for sampling (0.0 - 2.0) */
  temperature?: number;
  /** Timeout for requests (ms) */
  timeout?: number;
}

const DEFAULT_CONFIG: Partial<LlmClientConfig> = {
  baseUrl: 'http://localhost:11434',
  model: 'llama3',
  maxTokens: 4096,
  temperature: 0.7,
  timeout: 60000,
};

/**
 * LLM Client for local models via Ollama API.
 */
export class LlmClient {
  private config: LlmClientConfig;

  constructor(config?: Partial<LlmClientConfig>) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
    } as LlmClientConfig;
  }

  /**
   * Execute a prompt and return the full response.
   */
  async generate(
    prompt: string,
    systemPrompt?: string
  ): Promise<LlmResponse> {
    const startTime = Date.now();

    const body = {
      model: this.config.model,
      prompt,
      system: systemPrompt,
      stream: false,
      options: {
        num_predict: this.config.maxTokens,
        temperature: this.config.temperature,
      },
    };

    const response = await this.fetchWithTimeout(
      `${this.config.baseUrl}/api/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Ollama API error (${response.status}): ${errorText}`
      );
    }

    const data = await response.json() as {
      response: string;
      prompt_eval_count?: number;
      eval_count?: number;
      total_time?: number;
    };

    const latency = Date.now() - startTime;

    return {
      text: data.response,
      model: this.config.model,
      promptTokens: data.prompt_eval_count,
      responseTokens: data.eval_count,
      latency,
      streamed: false,
    };
  }

  /**
   * Execute a prompt and stream the response.
   * Returns an async generator that yields chunks as they arrive.
   */
  async *generateStream(
    prompt: string,
    systemPrompt?: string
  ): AsyncGenerator<LlmStreamChunk, void, unknown> {
    const body = {
      model: this.config.model,
      prompt,
      system: systemPrompt,
      stream: true,
      options: {
        num_predict: this.config.maxTokens,
        temperature: this.config.temperature,
      },
    };

    const response = await this.fetchWithTimeout(
      `${this.config.baseUrl}/api/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Ollama API error (${response.status}): ${errorText}`
      );
    }

    if (!response.body) {
      throw new Error('Response body is null');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.trim()) {
            try {
              const chunk = JSON.parse(line) as {
                response: string;
                done: boolean;
              };
              yield {
                text: chunk.response,
                done: chunk.done,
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
      const response = await this.fetchWithTimeout(
        `${this.config.baseUrl}/api/tags`,
        { method: 'GET' }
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
    const response = await this.fetchWithTimeout(
      `${this.config.baseUrl}/api/tags`,
      { method: 'GET' }
    );

    if (!response.ok) {
      return [];
    }

    const data = await response.json() as {
      models: Array<{ name: string }>;
    };

    return data.models.map((m) => m.name);
  }

  /**
   * Update the client configuration.
   */
  updateConfig(config: Partial<LlmClientConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Get the current configuration.
   */
  getConfig(): LlmClientConfig {
    return { ...this.config };
  }

  /**
   * Fetch with a timeout.
   */
  private async fetchWithTimeout(
    url: string,
    options: RequestInit
  ): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.timeout || DEFAULT_CONFIG.timeout!
    );

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      return response;
    } finally {
      clearTimeout(timeout);
    }
  }
}

/**
 * Create a default LLM client instance.
 */
export function createLlmClient(config?: Partial<LlmClientConfig>): LlmClient {
  return new LlmClient(config);
}
