import {
  request as httpRequest,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from 'node:http';
import { pipeline } from 'node:stream';
import type { Connect, Plugin, PreviewServer, ViteDevServer } from 'vite';
import { isApplicationPathname, isProductPathname, pathnameOf } from './host-paths';

/** A Connect middleware, as Vite's `server.middlewares.use` takes one. */
export type RustHostMiddleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: Connect.NextFunction,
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

/** A `Host` naming this machine's loopback interface, on any port. */
const LOOPBACK_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/iu;

/** The authority an `Origin` names (`<scheme>://<authority>`), or `undefined` for `null` and the like. */
const originAuthority = (origin: string): string | undefined => URL.parse(origin)?.host;

/**
 * The request's headers as the Rust host must see them. It refuses any `Host`
 * but its own (Storage ST-120), and refuses a change whose `Origin` names
 * another authority than its `Host` (Storage ST-123). So `Host` names the
 * Rust host, and an `Origin` that named the Vite host, the page's own origin,
 * names the Rust host too; any other `Origin` passes unchanged and is still
 * refused there. {@link rustHostMiddleware} has already refused a request whose
 * own `Host` is not a loopback one, which this would otherwise hide.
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

/**
 * Once the headers are written, a Rust host that stops part-way through the
 * body can only be reported by ending the connection, so the browser sees a
 * failed request rather than waiting on the rest.
 */
const writeUpstream = (response: ServerResponse, upstream: IncomingMessage): void => {
  response.writeHead(upstream.statusCode ?? 502, endToEnd(upstream.headers));
  pipeline(upstream, response, (error) => {
    if (error) response.destroy(error);
  });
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
 * Such a request is refused 421 unless its `Host` is a loopback one: a page
 * reached through DNS rebinding names its own host, and neither later check
 * would see that. Vite's runs after a plugin's middleware
 * (`test/unit/development-host.test.ts` › "refuses a Host that is not a
 * loopback one before Vite checks it"), and the Rust host is sent its own name.
 *
 * A Rust host that cannot be reached, or that drops the request before
 * answering it, is handed to `next` as an error, so the request fails rather
 * than hanging. A request the browser abandons is abandoned at the Rust host
 * too, and is no failure to hand on.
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
    if (!LOOPBACK_HOST.test(request.headers.host ?? '')) {
      response.writeHead(421, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
      response.end('This server answers only requests for a loopback address.');
      return;
    }
    let hasAnswered = false;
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
        hasAnswered = true;
        if (!owned && upstream.statusCode === 200) {
          upstream.resume();
          next();
          return;
        }
        writeUpstream(response, upstream);
      },
    );
    response.once('close', () => {
      if (!response.writableFinished) outgoing.destroy();
    });
    // Every failure before the answer is an `error` on `outgoing`, including a
    // connection lost once the request has been sent, which `pipeline` does not
    // report; `a Rust host that drops a request before answering it` in
    // `test/unit/vite-rust-host-proxy.test.ts` holds that. After the answer an
    // error here is ignored: `writeUpstream` ends the response, or Vite does
    // for a product address passed on to it.
    outgoing.on('error', (error) => {
      if (!hasAnswered && !response.destroyed) next(error);
    });
    pipeline(request, outgoing, () => undefined);
  };
};

/**
 * Put {@link rustHostMiddleware} ahead of Vite's own middleware, in the
 * development server and in the preview server the drag benchmark's production
 * mode runs.
 */
export const rustHostProxyPlugin = (port: number): Plugin => {
  const proxy = (server: ViteDevServer | PreviewServer): void => {
    server.middlewares.use(rustHostMiddleware(port));
  };
  return { name: 'rust-host-proxy', configureServer: proxy, configurePreviewServer: proxy };
};
