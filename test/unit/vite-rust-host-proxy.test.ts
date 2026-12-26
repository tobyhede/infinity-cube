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

/**
 * A Vite stand-in: the middleware, then `vite` for whatever it passes on. Each
 * call to `next` is recorded in `passedOn`, with the error it was handed.
 */
const startViteStandIn = async (
  upstreamPort: number,
  passedOn: unknown[] = [],
): Promise<number> => {
  const middleware = rustHostMiddleware(upstreamPort);
  return listen(
    createServer((request, response) => {
      middleware(request, response, (error) => {
        passedOn.push(error);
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
    const vite = await startViteStandIn(upstream.port);

    const answer = await send(vite, method, path);

    expect(answer).toMatchObject({ status: 201, body: 'from rust' });
    expect(answer.headers['x-from']).toBe('rust');
    expect(upstream.received.map(({ method: m, url }) => [m, url])).toEqual([[method, path]]);
  });

  it('names the Rust host in Host, as it refuses any other (Storage ST-120)', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: '' }));
    const vite = await startViteStandIn(upstream.port);

    await send(vite, 'GET', '/api/spaces');

    expect(upstream.received[0]?.headers.host).toBe(`127.0.0.1:${String(upstream.port)}`);
  });

  it('carries a request body and the query to the Rust host', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: 'committed' }));
    const vite = await startViteStandIn(upstream.port);

    await send(vite, 'POST', '/api/spaces?x=1', { 'content-type': 'application/json' }, '{"a":1}');

    expect(upstream.received[0]).toMatchObject({
      method: 'POST',
      url: '/api/spaces?x=1',
      body: '{"a":1}',
    });
    expect(upstream.received[0]?.headers['content-type']).toBe('application/json');
  });

  it('names the Rust host in an Origin that named the Vite host, so a same-origin change stays same-origin', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: '' }));
    const vite = await startViteStandIn(upstream.port);

    await send(vite, 'POST', '/api/spaces', { origin: `http://127.0.0.1:${String(vite)}` }, '{}');

    expect(upstream.received[0]?.headers.origin).toBe(`http://127.0.0.1:${String(upstream.port)}`);
  });

  it('passes an Origin naming another site unchanged, so the Rust host still refuses it', async () => {
    const upstream = await startUpstream(() => ({ status: 403, body: 'cross-site' }));
    const vite = await startViteStandIn(upstream.port);

    const answer = await send(
      vite,
      'POST',
      '/api/spaces',
      { origin: 'http://attacker.example' },
      '{}',
    );

    expect(answer.status).toBe(403);
    expect(upstream.received[0]?.headers.origin).toBe('http://attacker.example');
  });

  it.each(['localhost', 'LOCALHOST:5173', '127.0.0.1', '127.0.0.1:5173', '[::1]:5173'])(
    'passes a request naming the loopback host %s',
    async (host) => {
      const upstream = await startUpstream(() => ({ status: 200, body: 'rust' }));
      const vite = await startViteStandIn(upstream.port);

      expect(await send(vite, 'GET', '/api/spaces', { host })).toMatchObject({ body: 'rust' });
    },
  );

  it.each([
    ['POST', '/api/spaces', 'rebound.example:5173'],
    ['GET', '/spaces/AAAAAAAAQACAAAAAAAAAQA', 'rebound.example:5173'],
    ['GET', `/assets/${EMPTY_ASSET_HASH}`, 'rebound.example'],
    ['GET', '/api/spaces', 'localhost.rebound.example'],
    ['GET', '/api/spaces', '127.0.0.1.rebound.example:5173'],
    ['GET', '/api/spaces', 'localhost:5173@rebound.example'],
  ])(
    'refuses %s %s naming the host "%s", as a page reached through DNS rebinding does',
    async (method, path, host) => {
      const upstream = await startUpstream(() => ({ status: 200, body: 'rust' }));
      const vite = await startViteStandIn(upstream.port);

      const answer = await send(vite, method, path, { host, origin: `http://${host}` });

      expect(answer.status).toBe(421);
      expect(upstream.received).toEqual([]);
    },
  );

  it.each([
    '/index.html',
    '/src/main.tsx',
    '/@vite/client',
    '/assets/index.js',
    '/node_modules/.vite/deps/react.js',
  ])('leaves %s, which is not a product address or the API, to Vite', async (path) => {
    const upstream = await startUpstream(() => ({ status: 500, body: 'rust' }));
    const vite = await startViteStandIn(upstream.port);

    const answer = await send(vite, 'GET', path);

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
    const vite = await startViteStandIn(upstream.port);

    const answer = await send(vite, 'GET', path);

    expect(answer).toMatchObject({ status, body: 'product answer' });
    expect(answer.headers.location).toBe('/spaces/AAAAAAAAQACAAAAAAAAAQA');
  });

  it('leaves an address the Rust host resolves to Vite, which serves the application', async () => {
    const upstream = await startUpstream(() => ({ status: 200, body: '<html>placeholder</html>' }));
    const vite = await startViteStandIn(upstream.port);

    const answer = await send(vite, 'GET', '/spaces/AAAAAAAAQACAAAAAAAAAQA');

    expect(answer).toMatchObject({ status: 200, body: 'vite' });
    expect(upstream.received.map(({ url }) => url)).toEqual(['/spaces/AAAAAAAAQACAAAAAAAAAQA']);
  });
});

describe('a Rust host that cannot be reached', () => {
  it('hands the failure to Vite rather than hanging the request', async () => {
    const closed = await listen(createServer());
    await new Promise<void>((resolve) => servers.pop()?.close(() => resolve()));
    const passedOn: unknown[] = [];
    const vite = await startViteStandIn(closed, passedOn);

    const answer = await send(vite, 'GET', '/api/spaces');

    expect(answer).toMatchObject({ status: 502, body: 'failed' });
    expect(passedOn).toEqual([expect.objectContaining({ code: 'ECONNREFUSED' })]);
  });
});

describe('a Rust host that drops a request before answering it', () => {
  it.each([
    ['GET', undefined],
    ['POST', '{"a":1}'],
  ])('hands the failure of a %s to Vite once rather than hanging it', async (method, body) => {
    const port = await listen(
      createServer((request) => {
        // Dropped once the whole request has been read and its sender has
        // seen it sent, so the failure comes after the request's own end.
        void readBody(request).then(() => setTimeout(() => request.socket.destroy(), 50));
      }),
    );
    const passedOn: unknown[] = [];
    const vite = await startViteStandIn(port, passedOn);

    const answer = await send(vite, method, '/api/spaces', {}, body);

    expect(answer).toMatchObject({ status: 502, body: 'failed' });
    expect(passedOn).toEqual([expect.objectContaining({ code: 'ECONNRESET' })]);
  });
});

describe('a Rust host that ends before it answers', () => {
  it('hands the failure to Vite rather than hanging the request', async () => {
    const port = await listen(
      createServer((request) => {
        // Past the end of the request, so nothing is left to send when it goes.
        request.resume().once('end', () => setImmediate(() => request.socket.destroy()));
      }),
    );
    const vite = await startViteStandIn(port);

    expect(await send(vite, 'GET', '/api/spaces')).toMatchObject({ status: 502, body: 'failed' });
  });
});

describe('a Rust host that stops part-way through an answer', () => {
  it('ends the response rather than leaving the request waiting', async () => {
    const port = await listen(
      createServer((request, response) => {
        request.resume();
        response.writeHead(200, { 'content-length': '1000' });
        response.write('part of ');
        setImmediate(() => response.socket?.destroy());
      }),
    );
    const vite = await startViteStandIn(port);

    const outcome = await send(vite, 'GET', '/api/spaces').then(
      () => 'completed',
      () => 'failed',
    );

    expect(outcome).toBe('failed');
  });
});

describe('a request the browser abandons', () => {
  it('abandons the request to the Rust host too, and reports no failure to Vite', async () => {
    const upstreamClosed = Promise.withResolvers<undefined>();
    const reachedUpstream = Promise.withResolvers<undefined>();
    const port = await listen(
      createServer((request) => {
        request.on('data', () => reachedUpstream.resolve(undefined));
        request.socket.once('close', () => upstreamClosed.resolve(undefined));
      }),
    );
    const passedOn: unknown[] = [];
    const middleware = rustHostMiddleware(port);
    const requestClosed = Promise.withResolvers<undefined>();
    const responseClosed = Promise.withResolvers<undefined>();
    const vite = await listen(
      createServer((request, response) => {
        request.once('close', () => requestClosed.resolve(undefined));
        response.once('close', () => responseClosed.resolve(undefined));
        middleware(request, response, (error) => passedOn.push(error));
      }),
    );

    const outgoing = httpRequest({
      host: '127.0.0.1',
      port: vite,
      method: 'POST',
      path: '/api/spaces',
      headers: { 'content-length': '1000' },
      agent: false,
    });
    outgoing.on('error', () => undefined);
    outgoing.write('part of a body');
    await reachedUpstream.promise;
    outgoing.destroy();

    await Promise.all([upstreamClosed.promise, requestClosed.promise, responseClosed.promise]);
    // Both sides have ended, so the abort has been reported to the proxy; the
    // delay is only a margin for callbacks already queued.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(passedOn).toEqual([]);
  });
});

describe('a request the browser abandons once its body has ended', () => {
  it('abandons the request to the Rust host too, before it answers', async () => {
    const upstreamClosed = Promise.withResolvers<undefined>();
    const reachedUpstream = Promise.withResolvers<undefined>();
    const port = await listen(
      createServer((request) => {
        request.resume();
        request.socket.once('close', () => upstreamClosed.resolve(undefined));
        reachedUpstream.resolve(undefined);
      }),
    );
    const vite = await startViteStandIn(port);

    const outgoing = httpRequest({
      host: '127.0.0.1',
      port: vite,
      method: 'GET',
      path: '/api/spaces',
      agent: false,
    });
    outgoing.on('error', () => undefined);
    outgoing.end();
    await reachedUpstream.promise;
    outgoing.destroy();

    await upstreamClosed.promise;
  });

  it('reports no failure to Vite, which would show it in the page', async () => {
    let reached: () => void = () => undefined;
    const reachedUpstream = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const upstreamPort = await listen(
      createServer((request) => {
        request.resume().once('end', () => reached());
      }),
    );
    const middleware = rustHostMiddleware(upstreamPort);
    const reported: unknown[] = [];
    let closed: () => void = () => undefined;
    const responseClosed = new Promise<void>((resolve) => {
      closed = resolve;
    });
    const vite = await listen(
      createServer((request, response) => {
        response.once('close', () => setTimeout(closed, 100));
        middleware(request, response, (error) => reported.push(error));
      }),
    );

    const outgoing = httpRequest({ host: '127.0.0.1', port: vite, path: '/api/x', agent: false });
    outgoing.on('error', () => undefined);
    outgoing.end();
    await reachedUpstream;
    outgoing.destroy();
    await responseClosed;

    expect(reported).toEqual([]);
  });

  it('survives the Rust host answering after the browser has gone', async () => {
    let answerUpstream: () => void = () => undefined;
    const upstreamAnswered = Promise.withResolvers<undefined>();
    const reachedUpstream = Promise.withResolvers<undefined>();
    const port = await listen(
      createServer((request, response) => {
        request.resume();
        answerUpstream = () => {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end('{}', () => upstreamAnswered.resolve(undefined));
          response.once('close', () => upstreamAnswered.resolve(undefined));
        };
        reachedUpstream.resolve(undefined);
      }),
    );
    const browserGone = Promise.withResolvers<undefined>();
    const middleware = rustHostMiddleware(port);
    const vite = await listen(
      createServer((request, response) => {
        response.once('close', () => browserGone.resolve(undefined));
        middleware(request, response, () => response.end('vite'));
      }),
    );

    const outgoing = httpRequest({
      host: '127.0.0.1',
      port: vite,
      method: 'GET',
      path: '/api/spaces',
      agent: false,
    });
    outgoing.on('error', () => undefined);
    outgoing.end();
    await reachedUpstream.promise;
    outgoing.destroy();
    await browserGone.promise;
    answerUpstream();

    await upstreamAnswered.promise;
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
});
