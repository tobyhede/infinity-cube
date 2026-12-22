import {
  request as httpRequest,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from 'node:http';
import type { Plugin } from 'vite';
import { isApplicationPathname, isProductPathname, pathnameOf } from './host-paths';

type Next = (error?: Error) => void;

/** A Connect middleware, as Vite's `server.middlewares.use` takes one. */
export type RustHostMiddleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: Next,
) => void;

/**
 * Headers that describe one connection rather than the message, so they are
 * never passed from one hop to the next (RFC 9110 section 7.6.1). Node frames
 * each side's body itself.
 */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const endToEnd = (headers: IncomingMessage['headers']): OutgoingHttpHeaders => {
  const kept: OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && !HOP_BY_HOP.has(name)) kept[name] = value;
  }
  return kept;
};

/** The authority an `Origin` names (`<scheme>://<authority>`), or `undefined` for `null` and the like. */
const originAuthority = (origin: string): string | undefined => URL.parse(origin)?.host;

/**
 * The request's headers as the Rust host must see them. It refuses any `Host`
 * but its own (Storage ST-114), and refuses a change whose `Origin` names
 * another authority than its `Host`. So `Host` names the Rust host, and an
 * `Origin` that named the Vite host, the page's own origin, names the Rust
 * host too; any other `Origin` passes unchanged and is still refused there.
 */
const forwardedHeaders = (request: IncomingMessage, rustHost: string): OutgoingHttpHeaders => {
  const headers = endToEnd(request.headers);
  const { origin, host } = request.headers;
  if (origin !== undefined && host !== undefined && originAuthority(origin) === host) {
    headers.origin = `http://${rustHost}`;
  }
  headers.host = rustHost;
  return headers;
};

const writeUpstream = (response: ServerResponse, upstream: IncomingMessage): void => {
  response.writeHead(upstream.statusCode ?? 502, endToEnd(upstream.headers));
  upstream.pipe(response);
};

/**
 * Pass each request the Rust host answers to the `infinity-cube` process
 * listening on `127.0.0.1:<port>`, and leave every other request to Vite.
 *
 * The API and stored assets are the Rust host's outright: its answer is the
 * answer. A product address (the root and `/spaces/...`) is answered by the
 * Rust host only when it has something to say about it — a redirect, or a
 * refusal (ADR 0069). When the address resolves it answers 200 with its own
 * application page, and that one is left to Vite, which serves the
 * application from source.
 *
 * A Rust host that cannot be reached is handed to `next` as an error, so the
 * request fails rather than hanging.
 */
export const rustHostMiddleware = (port: number): RustHostMiddleware => {
  const rustHost = `127.0.0.1:${String(port)}`;
  return (request, response, next) => {
    const pathname = pathnameOf(request.url);
    if (pathname === undefined) {
      next();
      return;
    }
    const owned = isApplicationPathname(pathname);
    if (!owned && !isProductPathname(pathname)) {
      next();
      return;
    }
    const outgoing = httpRequest(
      {
        host: '127.0.0.1',
        port,
        method: request.method,
        path: request.url,
        headers: forwardedHeaders(request, rustHost),
        setHost: false,
      },
      (upstream) => {
        if (!owned && upstream.statusCode === 200) {
          upstream.resume();
          next();
          return;
        }
        writeUpstream(response, upstream);
      },
    );
    outgoing.once('error', next);
    request.pipe(outgoing);
  };
};

/**
 * Put {@link rustHostMiddleware} ahead of Vite's own middleware in the
 * development server.
 */
export const rustHostProxyPlugin = (port: number): Plugin => ({
  name: 'rust-host-proxy',
  configureServer(server) {
    server.middlewares.use(rustHostMiddleware(port));
  },
});
