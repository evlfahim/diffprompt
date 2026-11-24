import {
  LlmClient,
  createLlmClient,
  createOllamaClient,
  createLlamaCppClient,
  LlmError,
} from '../diffprompt-core/llmClient';

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

function jsonResponse(body: unknown, status = 200, statusText = 'OK'): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  });
}

function streamResponse(lines: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line + '\n'));
      controller.close();
    },
  });
  return new Response(stream, { status, headers: { 'Content-Type': 'application/x-ndjson' } });
}

beforeEach(() => {
  mockFetch.mockReset();
});

describe('LlmClient - Ollama backend', () => {
  it('generates a response from /api/generate', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ response: 'hello', model: 'llama3', prompt_eval_count: 10, eval_count: 5 })
    );
    const client = new LlmClient({ model: 'llama3', maxRetries: 0 });
    const res = await client.generate('prompt', 'system');
    expect(res.text).toBe('hello');
    expect(res.model).toBe('llama3');
    expect(res.promptTokens).toBe(10);
    expect(res.responseTokens).toBe(5);
    expect(res.streamed).toBe(false);
    expect(res.latency).toBeGreaterThanOrEqual(0);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('http://localhost:11434/api/generate');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('llama3');
    expect(body.prompt).toBe('prompt');
    expect(body.system).toBe('system');
    expect(body.stream).toBe(false);
  });

  it('streams chunks from /api/generate', async () => {
    mockFetch.mockResolvedValueOnce(
      streamResponse([
        JSON.stringify({ response: 'Hel', done: false }),
        JSON.stringify({ response: 'lo', done: false }),
        JSON.stringify({ response: '', done: true, eval_count: 2 }),
      ])
    );
    const client = new LlmClient({ model: 'llama3' });
    const chunks: string[] = [];
    let done = false;
    for await (const chunk of client.generateStream('prompt')) {
      chunks.push(chunk.text);
      if (chunk.done) done = true;
    }
    expect(chunks.join('')).toBe('Hello');
    expect(done).toBe(true);
  });

  it('lists models from /api/tags', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ models: [{ name: 'llama3', model: 'llama3', digest: 'abc' }, { name: 'mistral', model: 'mistral', digest: 'def' }] })
    );
    const client = new LlmClient({ model: 'llama3' });
    const models = await client.listModels();
    expect(models).toEqual(['llama3', 'mistral']);
  });

  it('returns false from isAvailable on connection failure', async () => {
    mockFetch.mockRejectedValueOnce(new Error('fetch failed'));
    const client = new LlmClient({ model: 'llama3' });
    expect(await client.isAvailable()).toBe(false);
  });

  it('returns true from isAvailable when server responds', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ models: [] }));
    const client = new LlmClient({ model: 'llama3' });
    expect(await client.isAvailable()).toBe(true);
  });
});

describe('LlmClient - llama.cpp backend', () => {
  it('generates a response from /completion', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ content: 'answer', model: 'my-model', prompt_tokens: 3, tokens_predicted: 7 })
    );
    const client = new LlmClient({ model: 'my-model', baseUrl: 'http://localhost:8080', backend: 'llama-cpp', maxRetries: 0 });
    const res = await client.generate('prompt', 'sys');
    expect(res.text).toBe('answer');
    expect(res.promptTokens).toBe(3);
    expect(res.responseTokens).toBe(7);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('http://localhost:8080/completion');
    const body = JSON.parse(init.body as string);
    expect(body.prompt).toContain('sys');
    expect(body.prompt).toContain('prompt');
  });

  it('streams chunks from /completion', async () => {
    mockFetch.mockResolvedValueOnce(
      streamResponse([
        JSON.stringify({ content: 'a', stop: false }),
        JSON.stringify({ content: 'b', stop: true }),
      ])
    );
    const client = new LlmClient({ model: 'm', baseUrl: 'http://localhost:8080', backend: 'llama-cpp' });
    const chunks: string[] = [];
    for await (const chunk of client.generateStream('p')) chunks.push(chunk.text);
    expect(chunks.join('')).toBe('ab');
  });

  it('returns the configured model from listModels', async () => {
    const client = new LlmClient({ model: 'my-model', baseUrl: 'http://localhost:8080', backend: 'llama-cpp' });
    expect(await client.listModels()).toEqual(['my-model']);
  });
});

describe('LlmClient - error handling and retries', () => {
  it('throws LlmError on HTTP 404 (MODEL_NOT_FOUND)', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404, 'Not Found'));
    const client = new LlmClient({ model: 'x', maxRetries: 0 });
    await expect(client.generate('p')).rejects.toMatchObject({ code: 'MODEL_NOT_FOUND' });
  });

  it('retries on 500 and succeeds', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({}, 500, 'Server Error'))
      .mockResolvedValueOnce(jsonResponse({ response: 'ok', model: 'm' }));
    const client = new LlmClient({ model: 'm', maxRetries: 2, retryBaseDelay: 1 });
    const res = await client.generate('p');
    expect(res.text).toBe('ok');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('throws CONNECTION_REFUSED on network failure', async () => {
    mockFetch.mockRejectedValueOnce(new Error('fetch failed'));
    const client = new LlmClient({ model: 'm', maxRetries: 0 });
    await expect(client.generate('p')).rejects.toMatchObject({ code: 'CONNECTION_REFUSED' });
  });

  it('throws TIMEOUT when request exceeds timeout', async () => {
    mockFetch.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        })
    );
    const client = new LlmClient({ model: 'm', timeout: 20, maxRetries: 0 });
    await expect(client.generate('p')).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('does not retry non-retryable errors', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 400, 'Bad Request'));
    const client = new LlmClient({ model: 'm', maxRetries: 3, retryBaseDelay: 1 });
    await expect(client.generate('p')).rejects.toBeInstanceOf(LlmError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('factory functions', () => {
  it('createLlmClient defaults to ollama backend', () => {
    const client = createLlmClient({ model: 'm' });
    expect(client.getBackend()).toBe('ollama');
  });

  it('createOllamaClient sets ollama backend', () => {
    expect(createOllamaClient({ model: 'm' }).getBackend()).toBe('ollama');
  });

  it('createLlamaCppClient sets llama-cpp backend', () => {
    expect(createLlamaCppClient({ model: 'm' }).getBackend()).toBe('llama-cpp');
  });

  it('updateConfig re-initializes backend', () => {
    const client = createLlmClient({ model: 'm' });
    client.updateConfig({ backend: 'llama-cpp', baseUrl: 'http://localhost:8080' });
    expect(client.getBackend()).toBe('llama-cpp');
    expect(client.getConfig().baseUrl).toBe('http://localhost:8080');
  });
});
