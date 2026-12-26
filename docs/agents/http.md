# HTTP & Hono

Read this for the Fetch application in `packages/http`, which a mounted page runs in the browser, and for the wire contract it shares with the Rust host. No Node server runs it ([ADR 0202](../adr/0202-infinity-cube-is-the-one-command-and-the-one-server.md)). Read [Storage and hosts](../requirements/storage.md#http) for that contract and the [HTTP conformance guide](../../conformance/http/README.md) before changing the Rust host's half.

## Hono reference

Consult Hono's [RPC guide](https://hono.dev/docs/guides/rpc) for inferred client types and [best practices](https://hono.dev/docs/guides/best-practices) for route composition. Use the [full docs](https://hono.dev/llms-full.txt) when those pages omit the relevant API. For `bodyLimit`, use the full reference because `llms-small.txt` omits it.

## Route handling and media validation

- **Hono hands the host a rejected promise unless the app terminates every path.** Two rules, both load-bearing, both proven by regressions in `space-http-app.test.ts`. **Never call `context.notFound()` inside the handler `app.notFound()` installed** — Hono seeds the Context's not-found handler from the app's, so it re-enters itself until the stack blows, on every path off the declared contract including the trailing slash an address bar produces; return an explicit response instead, which is also what the RPC docs say when a client infers types. **Never rethrow from `onError`** — Hono does not convert that into a 500, it re-invokes the handler and lets the throw escape, so `app.fetch()` rejects and the page's request fails with no Problem Details body. A non-`Error` throw never reaches `onError` at all. An `onError` that returns a Response is entered once; one that rethrows is entered once per compose frame.
- **One media policy, or Hono's json validator silently hands you `{}`.** Its `jsonRegex` is narrower than RFC 9110 — it rejects space before `;`, spaces around `=`, `_` in a parameter name, and quoted strings containing `;` — and on disagreement it does not parse the body and reports nothing, which surfaced as a 400 about the fields of a body never read. `requireSupportedRequestMedia` therefore rewrites the header it has just validated to canonical `application/json`; don't remove that and don't add a second policy beside it. Relatedly, `content-type@2` validates **nothing** — `parse` has no throw path and answers `parse('garbage')` with `{ type: 'garbage' }` — so the hand-rolled scanner is the whole of this module's media validation, not a duplicate of the dependency.
- **Hono answers HEAD from the GET handler.** It strips the body, so a resource that does not intercept HEAD answers 200 carrying nothing; `unservedContractPath` is that interception, and it is shared with `app.notFound()` so the two cannot disagree about whether a non-UUID segment is a 400 or a 405. `space-http-app.test.ts` holds it.

## Commit input and body limits

- **Keep wire input separate from decoded output.** A JSON validator otherwise infers its input from its return type and can expose a decoded `bigint` instead of the wire revision. Use the named `decodeCommitBody` function so both `InputType` and `VF` are explicit. Supplying only `InputType` defaults the other type parameters and can erase the route from the inferred schema. Return each status from our typed middleware. A bare `MiddlewareHandler` erases its statuses from the inferred client contract. Run root `pnpm typecheck` to exercise the assertions in `space-http-app-types.test.ts`.
- **Count the bytes that arrive and bound the drain.** `requireBoundedCommitBody` strips `Content-Length` and counts the body. A pre-check against the header alone can return 413 for bytes the client never sent. Hono's `bodyLimit` trusts the declared length and can leave an overflowing reader locked. Drain up to `MAX_DRAINED_BODY_BYTES`, as the Rust host does to preserve keep-alive for a bounded overshoot. `space-http-app.test.ts` checks the read boundary, and the HTTP conformance suite checks socket reuse and termination on the Rust host.
- **A wire codec throws prose, not Zod.** Use [Storage's Problem Details contract](../requirements/storage.md#http) for response shape. For a located refusal, give the field path followed by the validation reason. Keep `decodeSnapshot`'s concise `safeParse` summary at the wire boundary.

## Asset and build routing

Use [Storage's HTTP rules](../requirements/storage.md#http) for asset admission, encoding refusals, response headers and request policy. A size refusal is `asset-too-large` (413), and unsupported content encoding is a separate 415 refusal.

In development, Vite passes `/api/…`, the collection path `/assets` and `/assets/<hash>` for a valid hash to the Rust host. Other paths under `/assets/` can be built scripts or styles and stay with Vite. Keep the routing proof in `test/unit/vite-rust-host-proxy.test.ts` when changing that boundary.
