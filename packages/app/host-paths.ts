// Relative, and by rule: a Vite config loads this in Node and externalizes bare
// specifiers. The module imports nothing, so bundling it brings nothing else
// of the package with it.
import { ASSET_COLLECTION_PATH, assetHashOfPath } from '../core/src/asset-hash';

/**
 * Whether `pathname` is one the server application owns outright: the API
 * (`/api` and below), the stored asset collection, or one stored asset
 * (ADR 0142). Assets live outside `/api` because an asset's URL is recorded in
 * `content` and read by the browser directly. Only a valid hash is the
 * application's: the built application's own scripts are served under the
 * same `/assets/`, and those belong to Vite.
 */
export const isApplicationPathname = (pathname: string): boolean =>
  pathname === '/api' ||
  pathname.startsWith('/api/') ||
  pathname === ASSET_COLLECTION_PATH ||
  assetHashOfPath(pathname) !== undefined;

/**
 * Whether `pathname` is one a product address answer may claim (ADR 0069):
 * the root, which redirects to the Meta Space, and `/spaces` and below.
 */
export const isProductPathname = (pathname: string): boolean =>
  pathname === '/' || pathname === '/spaces' || pathname.startsWith('/spaces/');

/**
 * The pathname of a request target, or `undefined` for one the URL parser
 * cannot read. Node's parser accepts targets that are not valid URL
 * references (`//[`, an empty IPv6 host), and such a target is certainly none
 * of the application's paths.
 */
export const pathnameOf = (target: string | undefined): string | undefined =>
  URL.parse(target ?? '/', 'http://infinity-cube.invalid')?.pathname ?? undefined;
