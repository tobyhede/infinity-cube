import { EMPTY_ASSET_REF, uuidSchema, type SpaceSnapshot, type UUID } from '@project/core';
import {
  AggregateInvariantError,
  PersistenceUnavailableError,
  decodeProblemDetails,
  encodeCommitRequest,
  problemCatalogue,
  type InfinityCubeProblemCode,
  type SpaceCommit,
  type AssetStore,
  type StoredSpaceRepository,
} from '@project/persistence';
import { describe, expect, it, vi } from 'vitest';
import {
  createSpaceHttpApp,
  CROSS_SITE_CHANGE_DETAIL,
  MAX_COMMIT_BODY_BYTES,
  MAX_DRAINED_BODY_BYTES,
} from '@project/http';
import { HTTPException } from 'hono/http-exception';

/** A request that initializes no Space mints nothing, so any mint is a failure here. */
const mintsNothing = (): UUID => {
  throw new Error('This request initializes no Space, so it mints no identity.');
};

/** Hands out the ids a first working load mints, in order, then refuses. */
const mintingIds =
  (...ids: UUID[]): (() => UUID) =>
  () => {
    const id = ids.shift();
    if (id === undefined) throw new Error('initializer minted too many ids');
    return id;
  };

const SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const TARGET_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000004');
const GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000005');
const snapshot: SpaceSnapshot = {
  id: SPACE_ID,
  document: { version: 1, title: 'One' },
  resources: [
    {
      id: RESOURCE_ID,
      document: { title: 'A', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
  ],
};
const loaded = { snapshot, revision: 0n, exportedRevision: null };

const updateCommit = (next = snapshot): SpaceCommit => ({
  changes: [{ kind: 'update', spaceId: SPACE_ID, snapshot: next, expectedRevision: 0n }],
});

const repository = (
  overrides: Partial<StoredSpaceRepository & AssetStore> = {},
): StoredSpaceRepository & AssetStore => ({
  storeAsset: () => Promise.reject(new Error('This repository stores no assets')),
  loadAsset: () => Promise.resolve(undefined),
  listSpaces: () => Promise.resolve([{ id: SPACE_ID, title: 'One' }]),
  loadSpace: () => Promise.resolve(loaded),
  loadAggregate: () =>
    Promise.resolve({ kind: 'loaded', aggregate: { metaSpaceId: SPACE_ID, spaces: [loaded] } }),
  commit: () =>
    Promise.resolve({
      kind: 'committed' as const,
      revisions: [{ spaceId: SPACE_ID, revision: 1n }],
      deletedSpaceIds: [],
    }),
  ...overrides,
});

// The identity is asserted, not just the status: several codes share one status
// — `invalid-request` and `invalid-space-id` are both 400 — so a status-only
// helper reads green when a request is refused by the wrong guard. `title` comes
// with it because the catalogue is what a client branches on, and a response
// naming a type whose title has drifted is a contract change wearing a status
// that has not.
const expectProblem = async (
  response: Response,
  code: InfinityCubeProblemCode,
  detail?: string,
) => {
  expect(response.status).toBe(problemCatalogue[code].status);
  expect(response.headers.get('content-type')).toBe('application/problem+json');
  expect(response.headers.get('cache-control')).toBe('no-store');
  const decoded = decodeProblemDetails(await response.json());
  expect(decoded.type).toBe(problemCatalogue[code].type);
  expect(decoded.title).toBe(problemCatalogue[code].title);
  if (detail !== undefined) expect(decoded.detail).toBe(detail);
  return decoded;
};

const postCommit = (app: ReturnType<typeof createSpaceHttpApp>, commit = updateCommit()) =>
  app.request('/api/spaces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(encodeCommitRequest(commit)),
  });

const OVERSIZED_DETAIL = `Send a request body no larger than ${MAX_COMMIT_BODY_BYTES} bytes.`;

const oversizedSnapshot: SpaceSnapshot = {
  ...snapshot,
  resources: [
    {
      id: RESOURCE_ID,
      // The bulk rides in the Title: a Markdown Resource's text is an asset (ADR 0142).
      document: {
        title: `A${'x'.repeat(1_048_576)}`,
        kind: 'markdown',
        content: { url: EMPTY_ASSET_REF },
      },
    },
  ],
};

describe('commit wire policy', () => {
  // Every judgement in this block is made at the wire, before the change set
  // means anything, so the repository must not be asked. A policy that produced
  // the right status while still handing the commit to storage would satisfy a
  // status-only assertion and lose the property the status exists to carry.
  const wireRejection = async (
    request: RequestInit,
    code: InfinityCubeProblemCode,
    detail?: string,
  ) => {
    const commit = vi.fn();
    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', request);

    const decoded = await expectProblem(response, code, detail);
    expect(commit).not.toHaveBeenCalled();
    return decoded;
  };

  const commitBody = (committed = snapshot) =>
    JSON.stringify(encodeCommitRequest(updateCommit(committed)));

  it.each([
    ['missing media type', undefined, 'Send the request as application/json.'],
    ['non-JSON media type', 'text/plain; charset=utf-8', 'Send the request as application/json.'],
    ['non-UTF-8 charset', 'application/json; charset=utf-16', 'Encode the JSON request as UTF-8.'],
    [
      'duplicate charset',
      'application/json; charset=utf-8; charset=utf-16',
      'Send the request as application/json.',
    ],
    [
      'malformed charset',
      'application/json; charset="utf-8',
      'Send the request as application/json.',
    ],
  ])('rejects %s', async (_name, contentType, detail) => {
    const request: RequestInit =
      contentType === undefined
        ? { method: 'POST', body: commitBody() }
        : { method: 'POST', headers: { 'Content-Type': contentType }, body: commitBody() };

    await wireRejection(request, 'unsupported-media-type', detail);
  });

  // A list naming `identity` beside another encoding is still a body this
  // application cannot read, so the guard compares the whole header rather than
  // asking whether `identity` appears in it.
  it.each(['gzip', 'br', 'deflate', 'gzip, identity'])(
    'rejects a %s-encoded request body',
    async (contentEncoding) => {
      await wireRejection(
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Encoding': contentEncoding },
          body: commitBody(),
        },
        'unsupported-media-type',
        'Send the request without content encoding.',
      );
    },
  );

  // `identity` is the one encoding a client may declare, in any case. Rejecting
  // it would refuse a request that says only what every other request means.
  it.each(['identity', 'Identity'])(
    'accepts a request declaring %s content encoding',
    async (contentEncoding) => {
      const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
        '/api/spaces',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Encoding': contentEncoding },
          body: commitBody(),
        },
      );

      expect(response.status).toBe(200);
    },
  );

  // The media judgement has to be reached before anything reads the body. Both
  // bodies here would be refused on their own — one is past the size cap, the
  // other is not JSON — so a 413 or a 400 in place of the 415 says the order has
  // inverted and a body under an unsupported charset is being decoded.
  it.each([
    ['a body over the size cap', `{"padding":"${'x'.repeat(MAX_COMMIT_BODY_BYTES)}"}`],
    ['a malformed body', '{'],
  ])('rejects an unsupported charset carrying %s before reading it', async (_name, body) => {
    await wireRejection(
      { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-16' }, body },
      'unsupported-media-type',
      'Encode the JSON request as UTF-8.',
    );
  });

  it.each([
    ['honest', String(MAX_COMMIT_BODY_BYTES + 500)],
    ['understated', '1'],
  ])('rejects a body over 1 MiB with an %s declared length', async (_name, contentLength) => {
    await wireRejection(
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': contentLength },
        body: commitBody(oversizedSnapshot),
      },
      'payload-too-large',
      OVERSIZED_DETAIL,
    );
  });

  it('measures the body rather than trusting an over-declared length', async () => {
    await wireRejection(
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': '1048577' },
        body: '{}',
      },
      'invalid-request',
      // Named, because a bare 400 would also be produced by a guard that read
      // the declared length and refused the request before decoding it — which
      // is the behaviour this case exists to rule out.
      'commit request has unexpected fields',
    );
  });

  it('rejects a streamed body over 1 MiB without a declared length', async () => {
    await wireRejection(
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: `{"padding":"${'x'.repeat(MAX_COMMIT_BODY_BYTES)}"}`,
      },
      'payload-too-large',
      OVERSIZED_DETAIL,
    );
  });

  // The drain is what lets a keep-alive connection survive its own 413, and it
  // buys that only by reading the body to its end. An honest overshoot well
  // inside the allowance is therefore pulled in full rather than abandoned once
  // the cap is passed.
  it('drains an oversized body that ends within the drain allowance', async () => {
    const chunk = 64 * 1024;
    const chunks = (MAX_COMMIT_BODY_BYTES * 4) / chunk;
    let pulled = 0;
    const overshoot = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled === chunks) {
          controller.close();
          return;
        }
        pulled += 1;
        controller.enqueue(new Uint8Array(chunk));
      },
    });
    const streamingRequest: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: overshoot,
      duplex: 'half',
    };
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces',
      streamingRequest,
    );

    expect(response.status).toBe(413);
    expect(pulled).toBe(chunks);
  });

  it('stops draining a body that keeps arriving past the drain allowance', async () => {
    const chunk = 64 * 1024;
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk;
        controller.enqueue(new Uint8Array(chunk));
      },
    });
    const streamingRequest: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: endless,
      duplex: 'half',
    };
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces',
      streamingRequest,
    );

    expect(response.status).toBe(413);
    // Two-sided, because each half is a different regression, and both are read
    // against the allowance rather than a literal — the number itself is a
    // policy choice this test has no business pinning. The lower bound is the
    // drain doing its job: stopping at the cap instead would leave the body
    // unconsumed and cost every honest overshoot its connection. The upper bound
    // is what the cap check consumed before the drain began, plus the allowance,
    // plus slack for the stream's own read-ahead — so a drain reading twice what
    // it is allowed fails here. The slack is eight chunks: how far a
    // `ReadableStream` reads ahead is a runtime detail, and a Node that read two
    // chunks ahead should not turn this red without a behaviour change.
    expect(pulled).toBeGreaterThan(MAX_DRAINED_BODY_BYTES);
    expect(pulled).toBeLessThanOrEqual(MAX_DRAINED_BODY_BYTES + MAX_COMMIT_BODY_BYTES + chunk * 8);
  });

  it('still answers 413 when the client vanishes mid-drain', async () => {
    let reads = 0;
    const flaky = new ReadableStream<Uint8Array>({
      pull(controller) {
        reads += 1;
        if (reads > 20) {
          controller.error(new Error('client disconnected'));
          return;
        }
        controller.enqueue(new Uint8Array(64 * 1024));
      },
    });
    const streamingRequest: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: flaky,
      duplex: 'half',
    };
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces',
      streamingRequest,
    );

    expect(response.status).toBe(413);
  });

  // The limit is a maximum, not a threshold the body must stay under, and both
  // framings are driven because the count is the only check either goes through.
  // A `>` quietly becoming `>=` would keep every oversize case above green while
  // failing every commit of exactly the permitted size.
  it('accepts a body of exactly the 1 MiB limit through both framings', async () => {
    const padded = (length: number): SpaceSnapshot => ({
      ...snapshot,
      resources: [
        {
          id: RESOURCE_ID,
          // The bulk rides in the Title: a Markdown Resource's text is an asset (ADR 0142).
          document: {
            title: `A${'x'.repeat(length)}`,
            kind: 'markdown',
            content: { url: EMPTY_ASSET_REF },
          },
        },
      ],
    });
    const overhead = commitBody(padded(0)).length;
    const body = commitBody(padded(MAX_COMMIT_BODY_BYTES - overhead));
    expect(new TextEncoder().encode(body).byteLength).toBe(MAX_COMMIT_BODY_BYTES);

    const declared = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(MAX_COMMIT_BODY_BYTES),
        },
        body,
      },
    );
    expect(declared.status).toBe(200);

    const streamed = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      },
    );
    expect(streamed.status).toBe(200);
  });

  // An absent charset and UTF-8 in any spelling both reach the handler. The last
  // three are RFC 9110 legal and Hono's own narrower json regex rejects them, so
  // without the rewrite `requireSupportedRequestMedia` performs they arrive at
  // the validator as `{}` and are answered 400 about a body never read — which
  // is why the commit the repository receives is asserted, not just the status.
  it.each([
    'application/json',
    'application/json; charset=utf-8',
    'Application/JSON; charset="UTF-8"',
    'application/json ; charset=utf-8',
    'application/json; charset = utf-8',
    'application/json; x_1=2',
    'application/json; foo="a;b"',
  ])('normalizes and accepts legal JSON media type %s', async (contentType) => {
    const commit = vi.fn(() =>
      Promise.resolve({
        kind: 'committed' as const,
        revisions: [{ spaceId: SPACE_ID, revision: 1n }],
        deletedSpaceIds: [],
      }),
    );
    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: commitBody(),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(commit).toHaveBeenCalledWith(updateCommit());
  });
});

describe('Space HTTP reads', () => {
  it('retains collection listing and lazy resource loading', async () => {
    // Which colour initialization stores is persistence's rule, held by its own
    // tests; every creation stores the arrow head shape (ADR 0105).
    const storedColour: unknown = expect.any(String);
    const base = repository();
    const commit = vi.fn((request: Parameters<typeof base.commit>[0]) => base.commit(request));
    const app = createSpaceHttpApp(repository({ commit }), { newId: mintingIds(MAP_ID, GRAPH_ID) });

    const collection = await app.request('/api/spaces');
    const resource = await app.request(`/api/spaces/${SPACE_ID}`);

    await expect(collection.json()).resolves.toEqual([{ id: SPACE_ID, title: 'One' }]);
    await expect(resource.json()).resolves.toEqual({
      snapshot: {
        ...snapshot,
        document: {
          ...snapshot.document,
          maps: [
            {
              id: MAP_ID,
              title: 'Map 1',
              kind: 'positioned',
              positions: {},
              graphs: [
                {
                  id: GRAPH_ID,
                  title: 'Graph 1',
                  color: storedColour,
                  headShape: 'arrow',
                  edges: [],
                },
              ],
              activeGraph: GRAPH_ID,
            },
          ],
          defaultMap: MAP_ID,
        },
      },
      revision: '1',
      exportedRevision: null,
    });
    expect(commit).toHaveBeenCalledOnce();
    expect(collection.headers.get('cache-control')).toBe('no-store');
    expect(resource.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });

  it('loads the complete aggregate from its own resource', async () => {
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/aggregate',
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      kind: 'loaded',
      aggregate: {
        metaSpaceId: SPACE_ID,
        spaces: [{ snapshot, revision: '0', exportedRevision: null }],
      },
    });
  });

  it('returns not found for an absent lazy resource', async () => {
    const response = await createSpaceHttpApp(
      repository({ loadSpace: () => Promise.resolve(undefined) }),
      { newId: mintsNothing },
    ).request(`/api/spaces/${TARGET_ID}`);

    await expectProblem(response, 'not-found');
  });

  it('hides and logs aggregate repository failures', async () => {
    const failure = new PersistenceUnavailableError('database credentials');
    const logError = vi.fn();
    const response = await createSpaceHttpApp(
      repository({ loadAggregate: () => Promise.reject(failure) }),
      { newId: mintsNothing, logError },
    ).request('/api/aggregate');

    await expectProblem(response, 'persistence-unavailable');
    expect(logError).toHaveBeenCalledWith('Failed to load the Space aggregate', failure);
  });

  // Broken stored state and an unreachable database are told apart by type
  // (`isAggregateInvariant`, which walks the cause chain): an invariant failure
  // is a permanent defect no retry cures (500), answered from a single read.
  // The second case is carried only on `cause`, because a store may wrap what
  // failed.
  it.each([
    { failure: 'a direct invariant failure', error: new AggregateInvariantError('broken') },
    {
      failure: 'an invariant failure carried only on cause',
      error: new Error('transaction rollback failed', {
        cause: new AggregateInvariantError('broken'),
      }),
    },
  ])('answers 500 internal-error for $failure', async ({ error }) => {
    let calls = 0;
    const response = await createSpaceHttpApp(
      repository({
        loadAggregate: () => {
          calls += 1;
          return Promise.reject(error);
        },
      }),
      { newId: mintsNothing },
    ).request('/api/aggregate');

    await expectProblem(response, 'internal-error');
    expect(calls).toBe(1);
  });

  // The unreachable arm is named (`PersistenceUnavailableError`)
  // rather than being whatever is not an invariant, so a failure that is
  // neither — a code defect, a driver failure nobody anticipated — is the third
  // case, and answers 500 `internal-error` rather than inheriting 503 by
  // default. 503 says "try again later", which is not something this code
  // knows about a failure it cannot name.
  it.each([
    {
      failure: 'an unreachable database',
      error: new PersistenceUnavailableError('connect ECONNREFUSED'),
      code: 'persistence-unavailable' as const,
    },
    {
      failure: 'a failure that is neither',
      error: new TypeError('Cannot read properties of undefined'),
      code: 'internal-error' as const,
    },
  ])('answers $failure as $code', async ({ error, code }) => {
    let calls = 0;
    const logError = vi.fn();
    const response = await createSpaceHttpApp(
      repository({
        loadAggregate: () => {
          calls += 1;
          return Promise.reject(error);
        },
      }),
      { newId: mintsNothing, logError },
    ).request('/api/aggregate');

    await expectProblem(response, code);
    expect(calls).toBe(1);
    expect(logError).toHaveBeenCalledWith('Failed to load the Space aggregate', error);
  });

  // The collection and single-Space reads answer by the same three
  // arms every other stored-seam route does: an outage is 503, and a failure
  // nothing has named is 500 rather than a 503 telling a client to wait out a
  // wrong password.
  it.each([
    {
      failure: new PersistenceUnavailableError('database down'),
      code: 'persistence-unavailable' as const,
      detail: 'Try the request again later.',
    },
    {
      failure: new AggregateInvariantError('broken'),
      code: 'internal-error' as const,
      detail: 'Stored repository state is not usable.',
    },
    {
      failure: new Error('database credentials'),
      code: 'internal-error' as const,
      detail: 'The request failed unexpectedly.',
    },
  ])(
    'hides and logs a collection or single-Space read failure as $code',
    async ({ failure, code, detail }) => {
      const logError = vi.fn();
      const app = createSpaceHttpApp(
        repository({
          listSpaces: () => Promise.reject(failure),
          loadSpace: () => Promise.reject(failure),
        }),
        { newId: mintsNothing, logError },
      );

      await expectProblem(await app.request('/api/spaces'), code, detail);
      await expectProblem(await app.request(`/api/spaces/${SPACE_ID}`), code, detail);
      expect(logError).toHaveBeenCalledWith('Failed to list spaces', failure);
      expect(logError).toHaveBeenCalledWith(`Failed to load space ${SPACE_ID}`, failure);
    },
  );

  it('contains a failing repository log sink as an internal error', async () => {
    const response = await createSpaceHttpApp(
      repository({ listSpaces: () => Promise.reject(new Error('database')) }),
      {
        newId: mintsNothing,
        logError: () => {
          throw new Error('logger');
        },
      },
    ).request('/api/spaces');

    await expectProblem(response, 'internal-error');
  });

  it('reports repository failures through the default error sink', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new PersistenceUnavailableError('database');

    const response = await createSpaceHttpApp(
      repository({ listSpaces: () => Promise.reject(failure) }),
      { newId: mintsNothing },
    ).request('/api/spaces');

    await expectProblem(response, 'persistence-unavailable');
    expect(logged).toHaveBeenCalledWith('Failed to list spaces', failure);
  });
  // The swallow arm of `invokeLogError`. Hono forwards an `Error` thrown by a
  // log sink to `onError`, which is the case above; a non-`Error` throw escapes
  // `app.fetch()` entirely and a host without a `.catch` is killed by Node for
  // the unhandled rejection. Every route that logs is driven, because the
  // containment is one helper and a route that stopped calling it would lose it.
  it('returns service unavailable when failure logging itself throws a non-Error', async () => {
    const failure = new PersistenceUnavailableError('repository failure');
    const options = {
      newId: mintsNothing,
      logError: () => {
        // JavaScript callers can violate the TypeScript convention; that is the regression case.
        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw 'logger failure';
      },
    };
    const responses = await Promise.all([
      createSpaceHttpApp(
        repository({ listSpaces: () => Promise.reject(failure) }),
        options,
      ).request('/api/spaces'),
      createSpaceHttpApp(repository({ loadSpace: () => Promise.reject(failure) }), options).request(
        `/api/spaces/${SPACE_ID}`,
      ),
      createSpaceHttpApp(
        repository({ loadAggregate: () => Promise.reject(failure) }),
        options,
      ).request('/api/aggregate'),
      postCommit(
        createSpaceHttpApp(repository({ commit: () => Promise.reject(failure) }), options),
      ),
    ]);

    await Promise.all(
      responses.map((response) =>
        expectProblem(response, 'persistence-unavailable', 'Try the request again later.'),
      ),
    );
  });
});

describe('Space HTTP aggregate commit', () => {
  it('posts the decoded non-empty change set to the repository', async () => {
    const commit = updateCommit();
    const commitRepository = vi.fn(() =>
      Promise.resolve({
        kind: 'committed' as const,
        revisions: [{ spaceId: SPACE_ID, revision: 7n }],
        deletedSpaceIds: [TARGET_ID],
      }),
    );

    const response = await postCommit(
      createSpaceHttpApp(repository({ commit: commitRepository }), { newId: mintsNothing }),
      commit,
    );

    expect(commitRepository).toHaveBeenCalledWith(commit);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      revisions: [{ spaceId: SPACE_ID, revision: '7' }],
      deletedSpaceIds: [TARGET_ID],
    });
  });

  it('returns every conflict through the persistence codec', async () => {
    const response = await postCommit(
      createSpaceHttpApp(
        repository({
          commit: () =>
            Promise.resolve({
              kind: 'conflict',
              conflicts: [{ spaceId: SPACE_ID, current: loaded }],
            }),
        }),
        { newId: mintsNothing },
      ),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      conflicts: [
        {
          spaceId: SPACE_ID,
          current: { snapshot, revision: '0', exportedRevision: null },
        },
      ],
    });
  });

  it('preserves stable aggregate-refusal identity and location fields', async () => {
    const error = {
      kind: 'space-reference-missing' as const,
      spaceId: SPACE_ID,
      resourceId: RESOURCE_ID,
      targetSpaceId: TARGET_ID,
    };
    const response = await postCommit(
      createSpaceHttpApp(
        repository({
          commit: () => Promise.resolve({ kind: 'aggregate-refused', errors: [error] }),
        }),
        { newId: mintsNothing },
      ),
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({ errors: [error] });
  });

  it('maps a rejected commit to request correction', async () => {
    const response = await postCommit(
      createSpaceHttpApp(
        repository({
          commit: () =>
            Promise.resolve({ kind: 'rejected', code: 'invalid-commit', message: 'Duplicate id' }),
        }),
        { newId: mintsNothing },
      ),
    );

    const problem = await expectProblem(response, 'invalid-request', 'Duplicate id');
    expect(problem.errors).toEqual([{ code: 'invalid-value', pointer: '' }]);
  });

  it('hides and logs repository failures', async () => {
    const failure = new PersistenceUnavailableError('database host');
    const logError = vi.fn();
    const response = await postCommit(
      createSpaceHttpApp(repository({ commit: () => Promise.reject(failure) }), {
        newId: mintsNothing,
        logError,
      }),
    );

    await expectProblem(response, 'persistence-unavailable');
    expect(logError).toHaveBeenCalledWith('Failed to commit spaces', failure);
  });

  // The third case at the commit route: a failure that is neither
  // broken stored state nor an unreachable database is not answered 503 by
  // default. It is logged, and answers 500 `internal-error`.
  it('answers a commit failure that is neither named arm as 500 internal-error', async () => {
    const failure = new TypeError('Cannot read properties of undefined');
    const logError = vi.fn();
    const response = await postCommit(
      createSpaceHttpApp(repository({ commit: () => Promise.reject(failure) }), {
        newId: mintsNothing,
        logError,
      }),
    );

    await expectProblem(response, 'internal-error');
    expect(logError).toHaveBeenCalledWith('Failed to commit spaces', failure);
  });

  // Judging a commit reads every stored Space, and broken stored state met
  // there is raised exactly as the aggregate read raises it — so an
  // `AggregateInvariantError` can reach this route, not only
  // `GET /api/aggregate`. Told apart from an unreachable database by type
  // (`isAggregateInvariant`), the same rule that route applies: a
  // defect no retry cures answers 500 `internal-error` rather than 503
  // `persistence-unavailable` — an operator-facing distinction, not yet a
  // client one (`http-backend.test.ts` pins both problem codes to the same
  // retryable `CommitResult`; see
  // `.scratch/database-persistence/issues/35-internal-error-has-no-distinct-client-treatment.md`).
  it.each([
    { failure: 'a direct invariant failure', error: new AggregateInvariantError('broken') },
    {
      failure: 'an invariant failure carried only on cause',
      error: new Error('transaction rollback failed', {
        cause: new AggregateInvariantError('broken'),
      }),
    },
  ])('answers 500 internal-error for $failure', async ({ error }) => {
    const response = await postCommit(
      createSpaceHttpApp(repository({ commit: () => Promise.reject(error) }), {
        newId: mintsNothing,
      }),
    );

    await expectProblem(response, 'internal-error');
  });
});

describe('Space HTTP commit request policy', () => {
  const encoded = encodeCommitRequest(updateCommit());
  const [encodedChange] = encoded.changes;

  // Each case carries the guard that should refuse it. Asserting only the 400
  // lets any case pass on any other guard's refusal — a noncanonical revision
  // rejected as an unexpected field reads as green, and the envelope decoder
  // could lose a whole arm without a single test noticing.
  it.each([
    ['an array envelope', [], /^commit request must be an object$/],
    [
      'an unexpected envelope field',
      { ...encoded, extra: true },
      /^commit request has unexpected fields$/,
    ],
    ['changes that are not an array', { changes: {} }, /^commit changes must be an array$/],
    ['an empty change set', { changes: [] }, /^commit changes must be non-empty$/],
    [
      'a change that is not an object',
      { changes: ['update'] },
      /^commit change must be an object$/,
    ],
    [
      'a change of an unknown kind',
      { changes: [{ ...encodedChange, kind: 'replace' }] },
      /^commit change has an unknown kind$/,
    ],
    [
      'an unexpected change field',
      { changes: [{ ...encodedChange, extra: true }] },
      /^update change has unexpected fields$/,
    ],
    [
      'a noncanonical revision',
      { changes: [{ ...encodedChange, expectedRevision: '01' }] },
      /^expectedRevision must be a canonical non-negative decimal string$/,
    ],
    [
      'a schema-invalid snapshot',
      {
        changes: [
          {
            ...encodedChange,
            snapshot: { ...snapshot, document: { ...snapshot.document, title: '' } },
          },
        ],
      },
      // The snapshot guard, naming the field it refused: a bare /title/ would
      // also pass on an envelope guard that happened to mention the word.
      /^update change snapshot is invalid: document\.title/,
    ],
  ])('rejects %s as an invalid request', async (_name, body, expectedMessage) => {
    const commit = vi.fn();
    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const refusal = await expectProblem(response, 'invalid-request');
    expect(refusal.detail).toMatch(expectedMessage);
    expect(commit).not.toHaveBeenCalled();
  });

  /*
   * Problem `detail` is the display-prose contract, and every other 400 honours
   * it with a sentence. Zod serializes its whole issue array into
   * `Error.message`, so a snapshot that fails the schema would otherwise answer
   * with hundreds of characters of internal schema shape — a JSON document
   * nested inside a field the client renders as prose.
   */
  it('describes a schema-invalid snapshot in prose rather than serialized issues', async () => {
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          changes: [
            {
              ...encodedChange,
              snapshot: { ...snapshot, document: { ...snapshot.document, title: '' } },
            },
          ],
        }),
      },
    );

    const refusal = await expectProblem(response, 'invalid-request');
    expect(refusal.detail).toContain('snapshot is invalid');
    expect(refusal.detail).toContain('document.title');
    expect(refusal.detail).not.toContain('{');
    expect(refusal.detail.length).toBeLessThan(200);
  });

  // `1e400` is valid JSON that decodes to `Infinity`, a number no stored
  // document can hold; the wire refuses it before the repository is asked.
  it('refuses a coordinate that overflows to infinity without calling the repository', async () => {
    const commit = vi.fn();
    const positioned: SpaceSnapshot = {
      ...snapshot,
      document: {
        ...snapshot.document,
        defaultMap: MAP_ID,
        maps: [
          {
            id: MAP_ID,
            title: 'Map 1',
            kind: 'positioned',
            positions: { [RESOURCE_ID]: { x: 0, y: 0 } },
            graphs: [{ id: GRAPH_ID, title: 'Graph 1', edges: [] }],
            activeGraph: GRAPH_ID,
          },
        ],
      },
    };
    const body = JSON.stringify(encodeCommitRequest(updateCommit(positioned))).replace(
      '"x":0',
      '"x":1e400',
    );
    expect(body).toContain('"x":1e400');

    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    const refusal = await expectProblem(response, 'invalid-request');
    expect(refusal.detail).toMatch(
      /^update change snapshot is invalid: document\.maps\.0\.positions/,
    );
    expect(commit).not.toHaveBeenCalled();
  });

  it('rejects a malformed body without calling the repository', async () => {
    const commit = vi.fn();
    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });

    await expectProblem(response, 'invalid-request');
    expect(commit).not.toHaveBeenCalled();
  });

  // ADR 0160: a string no UTF-8 file or store can hold is answered as text
  // that is not JSON, wherever it is.
  it.each([
    ['a value', String.raw`{"changes":[{"kind":"delete","spaceId":"\ud800"}]}`],
    ['a key', String.raw`{"changes":[],"\udc00":1}`],
  ])('rejects a lone surrogate escape in %s as a malformed body', async (_where, body) => {
    const commit = vi.fn();
    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    const refusal = await expectProblem(
      response,
      'invalid-request',
      'Malformed JSON in request body',
    );
    expect(refusal.errors).toBeUndefined();
    expect(commit).not.toHaveBeenCalled();
  });

  // ADR 0160 keeps this difference: the Rust host refuses a body nested deeper
  // than its intake reads (512 levels) as malformed, and this application
  // decodes it, here as a Resource of a kind no plugin draws carried whole.
  it('decodes a body nested deeper than the Rust host reads', async () => {
    const commit = vi.fn(() =>
      Promise.resolve({
        kind: 'committed' as const,
        revisions: [{ spaceId: SPACE_ID, revision: 1n }],
        deletedSpaceIds: [],
      }),
    );
    const levels = 600;
    const content = `${'{"a":'.repeat(levels)}{}${'}'.repeat(levels)}`;
    const body = JSON.stringify(
      encodeCommitRequest(
        updateCommit({
          ...snapshot,
          resources: [
            { id: RESOURCE_ID, document: { title: 'Deep', kind: 'vnd.acme.deep', content: {} } },
          ],
        }),
      ),
    ).replace('"content":{}', `"content":${content}`);
    expect(body).toContain(content);

    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    expect(response.status).toBe(200);
    expect(commit).toHaveBeenCalledOnce();
  });

  // A media-typed request with no body at all is the one path through
  // `requireBoundedCommitBody` that never reads a byte, and it must reach the
  // decoder rather than be answered by the size guard.
  it('rejects a media-typed request with no body', async () => {
    const commit = vi.fn();
    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request('/api/spaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });

    await expectProblem(response, 'invalid-request');
    expect(commit).not.toHaveBeenCalled();
  });
});

describe('Space HTTP method and path policy', () => {
  it.each([
    ['/api/spaces', 'GET, POST', 'Use GET or POST for the Space collection.'],
    ['/api/aggregate', 'GET', 'Use GET for the aggregate resource.'],
    [`/api/spaces/${SPACE_ID}`, 'GET', 'Use GET for a Space resource.'],
  ])('advertises the methods for %s', async (path, allow, detail) => {
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(path, {
      method: 'DELETE',
    });

    await expectProblem(response, 'method-not-allowed', detail);
    expect(response.headers.get('allow')).toBe(allow);
  });

  it('refuses the retired PUT resource commit', async () => {
    const commit = vi.fn();
    const response = await createSpaceHttpApp(repository({ commit }), {
      newId: mintsNothing,
    }).request(`/api/spaces/${SPACE_ID}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(encodeCommitRequest(updateCommit())),
    });

    await expectProblem(response, 'method-not-allowed');
    expect(response.headers.get('allow')).toBe('GET');
    expect(commit).not.toHaveBeenCalled();
  });

  it('keeps invalid ids distinct from undeclared paths', async () => {
    const app = createSpaceHttpApp(repository(), { newId: mintsNothing });

    await expectProblem(await app.request('/api/spaces/not-a-uuid'), 'invalid-space-id');
    await expectProblem(await app.request('/api/unknown'), 'not-found');
  });

  // Hono routes HEAD to the GET handler and strips the body, so a route tree
  // that stopped intercepting HEAD would answer 200 carrying nothing rather
  // than 405 — a status difference invisible in the body, which is why `Allow`
  // and the media type are asserted here and not only the status. The three
  // paths are separate arms of `unservedContractPath` and each must match: an
  // arm that stopped matching falls through to the GET graph.
  it.each([
    ['the collection', '/api/spaces', 'GET, POST'],
    ['the aggregate resource', '/api/aggregate', 'GET'],
    ['a Space resource', `/api/spaces/${SPACE_ID}`, 'GET'],
  ])('does not add an implicit HEAD resource for %s', async (_name, path, allow) => {
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(path, {
      method: 'HEAD',
    });

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe(allow);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    await expect(response.text()).resolves.toBe('');
  });

  // The declared methods reject a non-UUID through `validateSpaceId`, so this
  // reaches the same judgement by the other graph: an undeclared method has no
  // validator to run and lands in `app.notFound()`, which has to identify the
  // path itself rather than advertise `Allow` for a resource that cannot exist.
  //
  // HEAD is in that same position and must reach the same judgement. A guard
  // that matches the resource shape without reading the identity answers 405
  // `Allow: GET` for a path no method can address, so it advertises a resource
  // that cannot exist and disagrees with GET on the same URL.
  it.each([
    ['an undeclared method', 'DELETE'],
    // Hono strips a HEAD response's body itself, so the guard that intercepts
    // HEAD is observable only in the status and headers. The empty string is
    // asserted rather than ignored: it is why the guard cannot simply be
    // deleted and left to the GET graph, which answers 200 with nothing.
    ['HEAD', 'HEAD'],
  ])('rejects an invalid path identity for %s', async (_name, method) => {
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces/not-a-uuid',
      {
        method,
      },
    );

    expect(response.status).toBe(400);
    expect(response.headers.get('allow')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    if (method === 'HEAD') {
      await expect(response.text()).resolves.toBe('');
    } else {
      await expectProblem(response, 'invalid-space-id', 'Use a UUID for the Space id.');
    }
  });

  // The `undefined` arm of `unservedContractPath`, which nothing else reaches:
  // a path not on the contract at all has no `Allow` to advertise, so the HEAD
  // guard has to let it fall through to `app.notFound()` rather than answer 405
  // for a resource that does not exist. A guard returning a refusal here instead
  // would pass every other case in this file.
  it('lets HEAD fall through to not-found for a path off the contract', async () => {
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/unknown',
      {
        method: 'HEAD',
      },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get('allow')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    await expect(response.text()).resolves.toBe('');
  });

  // `c.notFound()` inside the handler installed by `app.notFound()` calls that
  // same handler — Hono seeds the Context's not-found handler from the app's —
  // so it recurses until the stack blows. Every path off the declared contract
  // reached it, including the trailing slash a browser address bar produces.
  it.each(['/', '/api', '/api/spaces/', '/api/aggregate/', '/index.html', '/api/spaces/one/two'])(
    'answers %s outside the declared contract without recursing',
    async (path) => {
      const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
        path,
      );

      await expectProblem(response, 'not-found', 'Use a declared Space API path.');
    },
  );
});

// The normalization matches `Content-Type` exactly, which holds only while
// `c.json()` sets a bare `application/json` for Hono to rewrite. An upgrade
// emitting its own `charset` would not match, and every JSON response would
// silently carry a different header than the commit path pinned above — so the
// invariant is asserted across the whole status range rather than one path.
// The rule `conformance/http/wire-cases.ts` holds the Rust host to, on this
// application (ADR 0161, Storage ST-123).
describe('Space HTTP cross-site changes', () => {
  const HOST = '127.0.0.1:4173';
  const OWN_ORIGIN = `http://${HOST}`;

  /** The statuses of an asset and a commit sent with `headers`, and what reached the repository. */
  const change = async (headers: Readonly<Record<string, string>>) => {
    const storeAsset = vi.fn(() => Promise.resolve('stored' as const));
    const store = repository();
    const commit = vi.fn((request: SpaceCommit) => store.commit(request));
    const app = createSpaceHttpApp(repository({ storeAsset, commit }), { newId: mintsNothing });
    const asset = await app.request('/assets', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'text/plain' },
      body: 'text',
    });
    const space = await app.request('/api/spaces', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(encodeCommitRequest(updateCommit())),
    });
    return { asset, space, storeAsset, commit };
  };

  it.each([
    ['another site', { 'Sec-Fetch-Site': 'cross-site', Origin: OWN_ORIGIN, Host: HOST }],
    ['another subdomain', { 'Sec-Fetch-Site': 'same-site', Origin: OWN_ORIGIN, Host: HOST }],
    ['a foreign Origin', { Origin: 'http://attacker.example', Host: HOST }],
    ['another port', { Origin: 'http://127.0.0.1:5173', Host: HOST }],
    ['a null Origin', { Origin: 'null', Host: HOST }],
    [
      'a foreign Origin said to be same-origin',
      { 'Sec-Fetch-Site': 'same-origin', Origin: 'http://attacker.example', Host: HOST },
    ],
  ])('refuses a change from %s, asking the repository nothing', async (_, headers) => {
    const { asset, space, storeAsset, commit } = await change(headers);

    await expectProblem(asset, 'forbidden', CROSS_SITE_CHANGE_DETAIL);
    await expectProblem(space, 'forbidden', CROSS_SITE_CHANGE_DETAIL);
    expect(storeAsset).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it.each([
    [
      'its own page',
      { 'Sec-Fetch-Site': 'same-origin', Origin: 'http://LOCALHOST:4173', Host: 'localhost:4173' },
    ],
    ['the address bar', { 'Sec-Fetch-Site': 'none' }],
    ['its own Origin alone', { Origin: OWN_ORIGIN, Host: HOST }],
    ['an Origin with no Host to judge it by', { Origin: 'http://attacker.example' }],
  ])('serves a change from %s', async (_, headers) => {
    const { asset, space } = await change(headers);

    expect([asset.status, space.status]).toEqual([201, 200]);
  });

  it('serves a read whatever site a browser says sent it', async () => {
    const response = await createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
      '/api/spaces',
      {
        headers: { 'Sec-Fetch-Site': 'cross-site', Origin: 'http://attacker.example', Host: HOST },
      },
    );

    expect(response.status).toBe(200);
  });
});

describe('Space HTTP response media', () => {
  const JSON_MEDIA = 'application/json; charset=utf-8';
  const PROBLEM_MEDIA = 'application/problem+json';
  const post = (body: string, contentType = 'application/json') => ({
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });
  const commitBody = JSON.stringify(encodeCommitRequest(updateCommit()));

  it('normalizes the media type of every JSON response', async () => {
    const swallowed: unknown[] = [];
    const oversized = `{"padding":"${'x'.repeat(MAX_COMMIT_BODY_BYTES)}"}`;

    const cases = [
      {
        status: 200,
        contentType: JSON_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request('/api/spaces'),
      },
      {
        status: 200,
        contentType: JSON_MEDIA,
        request: () =>
          // The stored Space is mapless, so its first working load mints a Map and a Graph.
          createSpaceHttpApp(repository(), { newId: mintingIds(MAP_ID, GRAPH_ID) }).request(
            `/api/spaces/${SPACE_ID}`,
          ),
      },
      {
        status: 200,
        contentType: JSON_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request('/api/aggregate'),
      },
      {
        status: 404,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository({ loadSpace: () => Promise.resolve(undefined) }), {
            newId: mintsNothing,
          }).request(`/api/spaces/${SPACE_ID}`),
      },
      {
        status: 400,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
            '/api/spaces/not-a-uuid',
          ),
      },
      {
        status: 400,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
            '/api/spaces/not-a-uuid',
            { method: 'DELETE' },
          ),
      },
      {
        status: 404,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request('/off-contract'),
      },
      {
        status: 405,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request('/api/spaces', {
            method: 'DELETE',
          }),
      },
      {
        status: 200,
        contentType: JSON_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
            '/api/spaces',
            post(commitBody),
          ),
      },
      {
        status: 400,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
            '/api/spaces',
            post('not json'),
          ),
      },
      {
        status: 400,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
            '/api/spaces',
            post('{}'),
          ),
      },
      {
        status: 415,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
            '/api/spaces',
            post('{}', 'text/plain; charset=utf-8'),
          ),
      },
      {
        status: 413,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(repository(), { newId: mintsNothing }).request(
            '/api/spaces',
            post(oversized),
          ),
      },
      // Conflict and refusal encode whole documents rather than a message, so
      // each reaches `context.json` by a different graph than its neighbours —
      // and neither is a Problem, which is the distinction this pins.
      {
        status: 409,
        contentType: JSON_MEDIA,
        request: () =>
          createSpaceHttpApp(
            repository({
              commit: () =>
                Promise.resolve({
                  kind: 'conflict' as const,
                  conflicts: [{ spaceId: SPACE_ID, current: loaded }],
                }),
            }),
            { newId: mintsNothing },
          ).request('/api/spaces', post(commitBody)),
      },
      {
        status: 422,
        contentType: JSON_MEDIA,
        request: () =>
          createSpaceHttpApp(
            repository({
              commit: () =>
                Promise.resolve({
                  kind: 'aggregate-refused' as const,
                  errors: [
                    {
                      kind: 'space-reference-missing' as const,
                      spaceId: SPACE_ID,
                      resourceId: RESOURCE_ID,
                      targetSpaceId: TARGET_ID,
                    },
                  ],
                }),
            }),
            { newId: mintsNothing },
          ).request('/api/spaces', post(commitBody)),
      },
      {
        status: 503,
        contentType: PROBLEM_MEDIA,
        request: () =>
          createSpaceHttpApp(
            repository({
              listSpaces: () => Promise.reject(new PersistenceUnavailableError('down')),
            }),
            { newId: mintsNothing, logError: (message) => swallowed.push(message) },
          ).request('/api/spaces'),
      },
    ];

    const responses = await Promise.all(cases.map(async (testCase) => testCase.request()));

    expect(swallowed).toEqual(['Failed to list spaces']);
    responses.forEach((response, index) => {
      expect(response.status).toBe(cases[index]?.status);
      expect(response.headers.get('content-type')).toBe(cases[index]?.contentType);
      expect(response.headers.get('cache-control')).toBe('no-store');
    });
  });
});

describe('Space HTTP exception containment', () => {
  it.each([
    [400, 'invalid-request'],
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [405, 'method-not-allowed'],
    [408, 'request-timeout'],
    [413, 'payload-too-large'],
    [415, 'unsupported-media-type'],
    [422, 'invalid-snapshot'],
    [429, 'rate-limited'],
    [503, 'persistence-unavailable'],
    [418, 'internal-error'],
  ] as const)('maps an HTTP %s exception to %s', async (status, code) => {
    const app = createSpaceHttpApp(repository(), { newId: mintsNothing });
    app.get('/throw-http', () => {
      throw new HTTPException(status, { message: `status ${status}` });
    });

    await expectProblem(await app.request('/throw-http'), code, `status ${status}`);
  });

  /*
   * `new HTTPException(status)` with no `options.message` carries an empty
   * `Error#message`, and Problem Details requires a non-empty `detail`. The
   * catalogued title is the fallback, and it is named here rather than left
   * unasserted: `onError` must not throw its way out of this case, because Hono
   * has no third attempt and the throw would escape as an exception with no
   * message, losing the real status and code behind a generic 500.
   */
  it('supplies detail for a message-less HTTP exception', async () => {
    const app = createSpaceHttpApp(repository(), { newId: mintsNothing });
    app.get('/throw-http', () => {
      throw new HTTPException(401);
    });

    await expectProblem(
      await app.request('/throw-http'),
      'unauthorized',
      problemCatalogue.unauthorized.title,
    );
  });

  it('contains a non-HTTP throw even when its log sink also throws', async () => {
    const app = createSpaceHttpApp(repository(), {
      newId: mintsNothing,
      logError: () => {
        throw new Error('logger failed');
      },
    });
    app.get('/throw-value', () => {
      throw new Error('handler failed');
    });

    await expectProblem(await app.request('/throw-value'), 'internal-error');
  });
});
