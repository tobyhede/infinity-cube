import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
} from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { EMPTY_ASSET_HASH } from '@project/core';
import { rustHostMiddleware } from '../../packages/app/vite-rust-host-proxy';

/**
 * The middleware a Vite host puts in front of its own, passing every request
 * the Rust host answers (`/api`, stored assets, product addresses) to that
 * host. Driven here between two real loopback servers: a stand-in for the Rust
 * host that records what reached it, and a Vite stand-in whose `next` answers
 * `vite`.
 */

interface Received {
  readonly method: string;
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

const listen = (server: Server): Promise<number> =>
  new Promise((resolve) => {
    servers.push(server);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address instanceof Object) resolve(address.port);
    });
  });

const readBody = async (message: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of message) {
    if (chunk instanceof Buffer) chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
};

/** A Rust host stand-in answering `status` with `body`, recording each request. */
const startUpstream = async (
  answer: (received: Received) => {
    status: number;
    body: string;
    headers?: Record<string, string | string[]>;
  },
) => {
  const received: Received[] = [];
  const port = await listen(
    createServer((request, response) => {
      void readBody(request).then((body) => {
        const one = {
          method: request.method ?? '',
          url: request.url ?? '',
          headers: request.headers,
          body,
        };
        received.push(one);
        const { status, body: answered, headers } = answer(one);
        response.writeHead(status, headers);
        response.end(answered);
      });
    }),
  );
  return { port, received };
};

/** A Vite stand-in: the middleware, then `vite` for whatever it passes on. */
const startFront = async (upstreamPort: number): Promise<number> => {
  const middleware = rustHostMiddleware(upstreamPort);
  return listen(
    createServer((request, response) => {
      middleware(request, response, (error) => {
        response.statusCode = error === undefined ? 200 : 502;
        response.end(error === undefined ? 'vite' : 'failed');
      });
    }),
  );
};

interface Answer {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

const send = (
  port: number,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      { host: '127.0.0.1', port, method, path, headers, agent: false },
      (message) => {
        readBody(message).then(
          (text) =>
            resolve({ status: message.statusCode ?? 0, headers: message.headers, body: text }),
          reject,
        );
      },
    );
    outgoing.once('error', reject);
    outgoing.end(body);
  });

describe('passing requests to the Rust host', () => {
  it.each([
    ['GET', '/api/spaces'],
    ['GET', '/api'],
    ['GET', `/assets/${EMPTY_ASSET_HASH}`],
    ['POST', '/assets'],
  ])('passes %s %s to the Rust host and answers with its response', async (method, path) => {
    const upstream = await startUpstream(() => ({
      status: 201,
      body: 'from rust',
      headers: { 'x-from': 'rust' },
    }));
    const front = await startFront(upstream.port);

    const answer = await send(front, method, path);

    expect(answer).toMatchObject({ status: 201, body: 'from rust' });
    expect(answer.headers['x-from']).toBe('rust');
    expect(upstream.received.map(({ method: m, url }) => [m, url])).toEqual([[method, path]]);
  });

  it('names the Rust host in Host, as it refuses any other (Storage ST-114)', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: '' }));
    const front = await startFront(upstream.port);

    await send(front, 'GET', '/api/spaces');

    expect(upstream.received[0]?.headers.host).toBe(`127.0.0.1:${String(upstream.port)}`);
  });

  it('carries a request body and the query to the Rust host', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: 'committed' }));
    const front = await startFront(upstream.port);

    await send(front, 'POST', '/api/spaces?x=1', { 'content-type': 'application/json' }, '{"a":1}');

    expect(upstream.received[0]).toMatchObject({
      method: 'POST',
      url: '/api/spaces?x=1',
      body: '{"a":1}',
    });
    expect(upstream.received[0]?.headers['content-type']).toBe('application/json');
  });

  it('names the Rust host in an Origin that named the Vite host, so a same-origin change stays same-origin', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: '' }));
    const front = await startFront(upstream.port);

    await send(front, 'POST', '/api/spaces', { origin: `http://127.0.0.1:${String(front)}` }, '{}');

    expect(upstream.received[0]?.headers.origin).toBe(`http://127.0.0.1:${String(upstream.port)}`);
  });

  it('passes an Origin naming another site unchanged, so the Rust host still refuses it', async () => {
    const upstream = await startUpstream(() => ({ status: 403, body: 'cross-site' }));
    const front = await startFront(upstream.port);

    const answer = await send(
      front,
      'POST',
      '/api/spaces',
      { origin: 'http://attacker.example' },
      '{}',
    );

    expect(answer.status).toBe(403);
    expect(upstream.received[0]?.headers.origin).toBe('http://attacker.example');
  });

  it.each([
    '/index.html',
    '/src/main.tsx',
    '/@vite/client',
    '/assets/index.js',
    '/node_modules/.vite/deps/react.js',
  ])('leaves %s, which is not a product address or the API, to Vite', async (path) => {
    const upstream = await startUpstream(() => ({ status: 500, body: 'rust' }));
    const front = await startFront(upstream.port);

    const answer = await send(front, 'GET', path);

    expect(answer.body).toBe('vite');
    expect(upstream.received).toEqual([]);
  });
});

describe('product addresses', () => {
  it.each([
    [302, '/'],
    [404, '/spaces/AAAAAAAAQACAAAAAAAAAQA'],
    [400, '/spaces/not-an-id'],
    [405, '/spaces'],
  ])('answers the Rust host’s %i for %s', async (status, path) => {
    const upstream = await startUpstream(() => ({
      status,
      body: 'product answer',
      headers: { location: '/spaces/AAAAAAAAQACAAAAAAAAAQA' },
    }));
    const front = await startFront(upstream.port);

    const answer = await send(front, 'GET', path);

    expect(answer).toMatchObject({ status, body: 'product answer' });
    expect(answer.headers.location).toBe('/spaces/AAAAAAAAQACAAAAAAAAAQA');
  });

  it('leaves an address the Rust host resolves to Vite, which serves the application', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: '<html>placeholder</html>' }));
    const front = await startFront(upstream.port);

    const answer = await send(front, 'GET', '/spaces/AAAAAAAAQACAAAAAAAAAQA');

    expect(answer).toMatchObject({ status: 200, body: 'vite' });
    expect(upstream.received.map(({ url }) => url)).toEqual(['/spaces/AAAAAAAAQACAAAAAAAAAQA']);
  });
});

describe('a Rust host that cannot be reached', () => {
  it('hands the failure to Vite rather than hanging the request', async () => {
    const closed = await listen(createServer());
    await new Promise<void>((resolve) => servers.pop()?.close(() => resolve()));
    const front = await startFront(closed);

    const answer = await send(front, 'GET', '/api/spaces');

    expect(answer).toMatchObject({ status: 502, body: 'failed' });
  });
});
