import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import type { Plugin } from 'vite';
// Relative, and by rule: Vite loads this config in Node and externalizes bare
// specifiers, so `@project/http` would hand Node the package's TypeScript
// source and the dev server would not start at all. Type-only, so nothing of
// the package reaches the bundle either way — what it buys is that the seam
// this host writes is the one the runtime composes, rather than a second copy
// of it here, which is what the two had already become.
import type { ProductRequestResolver, ProductResponse } from '../http/src/index';
import { isApplicationPathname, pathnameOf } from './host-paths';

export interface FetchApplication extends ProductRequestResolver {
  fetch(request: Request, env?: unknown): Response | Promise<Response>;
  /** Releases what the runtime opened; a runtime that opens nothing has none. */
  close?(): Promise<void>;
}

/** The one member of Vite's development and preview `httpServer` this host reads. */
interface ClosingServer {
  once(event: 'close', listener: () => void): unknown;
}

interface SpaceHttpRuntime {
  createApp(options?: unknown): Promise<FetchApplication> | FetchApplication;
}

/** A runtime module the host loads by path, for the development and preview servers. */
export interface SpaceHttpModuleOptions {
  developmentModule: string;
  previewModule: string;
  runtimeOptions?: unknown;
  /** System boundary injection used only by the plugin's Node-level tests. */
  loadPreviewModule?: (modulePath: string) => Promise<unknown>;
}

/**
 * An application already composed in the process that starts Vite, for a
 * launcher that must keep hold of what it serves — Running stops its
 * application itself, flushing what it has not written, before it exits.
 * A module Vite loads is a separate instance the launcher could not reach.
 */
export interface SpaceHttpApplicationOptions {
  application: FetchApplication;
}

export type SpaceHttpPluginOptions = SpaceHttpModuleOptions | SpaceHttpApplicationOptions;

// `previewModule` is a filesystem path, and `import()` takes a module specifier.
// The two only coincide for tame POSIX paths: a `#` would start a URL fragment
// and a Windows drive letter reads as a scheme, so the conversion is explicit.
const defaultPreviewLoader = async (modulePath: string): Promise<unknown> =>
  import(pathToFileURL(modulePath).href);

type Next = (error?: unknown) => void;

/**
 * Whether the request is one the Fetch application owns outright
 * (`host-paths.ts`). A target the URL parser cannot read belongs to Vite: the
 * parse runs synchronously in the request handler, so a throw would escape the
 * middleware and leave the socket hanging.
 */
const isApplicationRequest = (request: IncomingMessage): boolean => {
  const pathname = pathnameOf(request.url);
  return pathname !== undefined && isApplicationPathname(pathname);
};

const pathname = (request: IncomingMessage): string | undefined => pathnameOf(request.url);

const writeProductResponse = (
  response: ServerResponse,
  product: ProductResponse,
  includeBody: boolean,
): void => {
  response.statusCode = product.status;
  for (const [name, value] of Object.entries(product.headers ?? {})) {
    response.setHeader(name, value);
  }
  response.end(includeBody ? product.body : undefined);
};

const asRuntime = (loaded: unknown, modulePath: string): SpaceHttpRuntime => {
  if (
    typeof loaded !== 'object' ||
    loaded === null ||
    // SAFETY: this probe is the shape check itself — a non-function `createApp`
    // (including a missing one) fails it and throws below before the widened
    // return can be reached.
    typeof (loaded as SpaceHttpRuntime).createApp !== 'function'
  ) {
    throw new Error(`${modulePath} does not export a createApp function`);
  }
  // SAFETY: the guard above confirmed `loaded` is a non-null object whose
  // `createApp` is a function — the one member `SpaceHttpRuntime` declares.
  // What that application then *answers* is checked where it is created: this
  // sees the module, and `resolveProductRequest` is on what `createApp` returns.
  return loaded as SpaceHttpRuntime;
};

/**
 * The application a runtime module creates, checked at startup. The module
 * probe in `asRuntime` sees `createApp`; this is the application it answers,
 * and the two are different objects. A runtime that hands back a bare Hono app
 * satisfies both the probe and this file's declared type, then fails on the
 * first request off the API tree with `created.resolveProductRequest is not a
 * function` — once per request, naming nothing that locates the runtime.
 * Startup is the last place the module can still be named, so it is where the
 * disagreement is reported.
 */
const loadApplication = async (
  runtime: Promise<unknown>,
  modulePath: string,
  runtimeOptions: unknown,
): Promise<FetchApplication> => {
  const created = await asRuntime(await runtime, modulePath).createApp(runtimeOptions);
  if (typeof created.resolveProductRequest !== 'function') {
    throw new Error(`${modulePath}'s createApp returns no resolveProductRequest`);
  }
  return created;
};

const installMiddleware = (
  register: (
    middleware: (request: IncomingMessage, response: ServerResponse, next: Next) => void,
  ) => void,
  application: Promise<FetchApplication>,
  httpServer: ClosingServer | null,
): void => {
  const host = application.then((created) =>
    // `getRequestListener` replaces `globalThis.Request`/`Response` with its own
    // lightweight classes unless `overrideGlobalObjects: false` is passed, and
    // it defines them non-writable and non-configurable, so the swap is
    // process-wide and permanent. Leave it enabled: the application rebuilds a
    // request to canonicalise its media type, and that calls the *global*
    // `Request` constructor on an instance this adapter made. Disabling the
    // override answers 500 to every commit; `vite-hono-host.test.ts` pins both
    // the accepted and the oversized path against exactly that change.
    ({
      created,
      handle: getRequestListener((request, env) => created.fetch(request, env)),
    }),
  );
  // A runtime that fails to load rejects once, here, and nothing is waiting on
  // it until the first request arrives — Node calls that an unhandled rejection
  // and takes the server down with it. Marking it handled costs nothing: the
  // same settled promise still delivers the real error to `next` per request.
  host.catch(() => undefined);
  // Vite restarts a development host in-process — editing a config file is
  // enough — and builds the replacement server, which runs `configureServer`
  // and opens a second runtime, before it closes this one. So the runtime is
  // released when this host's Node server closes, on restart and on shutdown
  // alike. Vite does not await the listener, so a failure to close is reported
  // here rather than thrown into its shutdown; a runtime that never loaded has
  // nothing to release, and its failure is already `next`'s to report.
  httpServer?.once('close', () => {
    void host
      .then(
        ({ created }) => created.close?.(),
        () => undefined,
      )
      .catch((error: unknown) => {
        console.error('Failed to close the Space HTTP runtime', error);
      });
  });
  register((request, response, next) => {
    if (isApplicationRequest(request)) {
      void host.then(({ handle }) => handle(request, response)).catch(next);
      return;
    }

    const productPath = pathname(request);
    if (productPath === undefined) {
      next();
      return;
    }
    // Every method, not only the ones a product address serves: which methods
    // those are is the application's answer to give, and gating here returned
    // the SPA fallback's 200 for a request the application had a status for.
    // A `HEAD` response carries no body; nothing else is elided, so a rejection
    // can still say why.
    void host
      .then(async ({ created }) => {
        const product = await created.resolveProductRequest(
          productPath,
          request.method ?? '',
          request.headers.accept,
        );
        if (product === undefined) next();
        else writeProductResponse(response, product, request.method !== 'HEAD');
      })
      .catch(next);
  });
};

/**
 * The application a server hosts: the one the launcher composed in process, or
 * the one the named runtime module creates.
 */
const hostedApplication = (
  options: SpaceHttpPluginOptions,
  loadModule: (modules: SpaceHttpModuleOptions) => Promise<FetchApplication>,
): Promise<FetchApplication> =>
  'application' in options ? Promise.resolve(options.application) : loadModule(options);

/** Host the fixed server-side persistence runtime without importing it at config time. */
export function spaceHttpPlugin(options: SpaceHttpPluginOptions): Plugin {
  return {
    name: 'space-http-persistence',
    configureServer(server) {
      const application = hostedApplication(options, (modules) =>
        loadApplication(
          server.ssrLoadModule(modules.developmentModule),
          modules.developmentModule,
          modules.runtimeOptions,
        ),
      );
      installMiddleware(
        (middleware) => server.middlewares.use(middleware),
        application,
        server.httpServer,
      );
    },
    configurePreviewServer(server) {
      const application = hostedApplication(options, (modules) => {
        const load = modules.loadPreviewModule ?? defaultPreviewLoader;
        return loadApplication(
          load(modules.previewModule),
          modules.previewModule,
          modules.runtimeOptions,
        );
      });
      installMiddleware(
        (middleware) => server.middlewares.use(middleware),
        application,
        server.httpServer,
      );
    },
  };
}
