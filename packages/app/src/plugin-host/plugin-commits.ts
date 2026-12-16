import { z } from 'zod';
import { assetRefSchema, isStoredAsset } from '@project/resource-api/domain';
import type { SaveTabSource } from '@project/resource-api/view/host';
import type { JsonValue, MapId, ResourceKind, ResourceDocument, ResourceId } from '@project/core';
import { canRetry, type ObserverErrorReporter, type SpaceSession } from '@project/persistence';
import type { Answer } from '@project/resource-api/domain';
import { BUSY_REFUSAL, type Assets, type ClaimOptions } from '@project/resource-api/view';
import type { ClaimHolder, PluginCommits, PluginHostClaim, PluginOperations } from '@project/ui';
import {
  describeAggregateRefusal,
  describeSourceSaveRefusal,
  describeAuthoringRefusal,
  describePersistenceFailure,
} from '../authoring-refusal';
import {
  CANVAS,
  type AuthoringResult,
  type DrawnCompletion,
  type Settle,
  type SettledResult,
  type SurfaceAuthoring,
} from '../space-authoring';
import type { OpenSpace, OpenSpaces } from '../open-spaces';
import {
  claimedElsewhere,
  heldByAnotherDrawing,
  holds,
  holdsNested,
  nestsUnderDeepest,
  type ClaimChain,
  type Drawing,
  type Embedding,
} from './claim-chain';
import { embedsEditor, type PluginGate } from './plugin-gate';

/**
 * What a plugin surface on the canvas is offered (ADR 0142): a commit per Edit
 * the surface allows, each answering how the Edit settled, and a Claim. The
 * host withdraws a commit as well as offering it: one the plugin kept from an
 * earlier render answers refused once the Space it was built against has been
 * replaced, and every surface's plain commits answer refused while exclusive
 * work runs anywhere, whose own commits stay live for that work alone.
 */

/** What decides whether a surface on the canvas offers commits at all. */
export interface PluginSurfaceFacts {
  /** Whether this canvas authors its Space. */
  readonly authorOnCanvas: boolean;
  /** Whether this Resource is the working Space's own, which may be authored here. */
  readonly editable: boolean;
  /**
   * Whether this canvas, withdrawn around an edit inside an Open Space
   * Resource, still offers Edit beside an open source edit (ED-37).
   */
  readonly besideNestedEdit: boolean;
}

/** Whether a surface offers commits: on an authoring canvas, for a Resource it may author. */
export const offersCommits = (facts: PluginSurfaceFacts): boolean =>
  facts.authorOnCanvas && facts.editable;

/** An answer that refuses, which a commit and a store each answer alike. */
type Refusal = { readonly refused: string };

const GONE: Refusal = { refused: 'This Resource has changed since it was drawn. Try again.' };
const BUSY: Refusal = { refused: BUSY_REFUSAL };
const BROKE: Answer = { refused: 'This change could not be made.' };
const EDIT_INSIDE: Refusal = { refused: 'Finish the edit in progress first.' };
const sourceContentSchema = z.object({ url: assetRefSchema });
const NOT_FOUND: Refusal = { refused: 'This Resource is no longer available.' };

/** A settled Edit as a plugin reads it, its refusal in the words every refusal is reported in. */
export const answerOf = (result: SettledResult): Answer => {
  switch (result.kind) {
    case 'completed':
      return 'completed';
    case 'unchanged':
      return 'unchanged';
    case 'refused':
      return { refused: describeAuthoringRefusal(result.refusal) };
  }
};

/**
 * Run an Edit and answer once it settles: at once for every answer but
 * `queued`, and for a queued one when the drain reaches it. An Edit that
 * throws is reported and answers refused, so a commit always settles.
 */
export function completeAsAnswer(
  run: (settle: Settle) => AuthoringResult,
  report: ObserverErrorReporter,
): Promise<Answer> {
  return new Promise((resolve) => {
    try {
      const result = run((settled) => resolve(answerOf(settled)));
      if (result.kind !== 'queued') resolve(answerOf(result));
    } catch (error) {
      report(error);
      resolve(BROKE);
    }
  });
}

/** What the canvas hands a plugin surface's commits to. */
export interface PluginHost {
  readonly mapId?: MapId | undefined;
  readonly gate: PluginGate;
  /**
   * The gate's chain as last published, which the canvas read to decorate its
   * Resources: what a surface is offered is built from it, and each commit
   * asks the gate itself when it is called.
   */
  readonly claims: ClaimChain;
  /**
   * The gate's parked source edits as last published, read with `claims`:
   * what a surface is offered is built from both. Absent, the gate's own.
   */
  readonly parked?: readonly ClaimChain[] | undefined;
  /** The Replacement epoch now, which a commit compares with the one it was built in. */
  readonly replacementEpoch: () => number;
  /** Complete an Edit where this canvas lands its Edits, told when a queued one settles. */
  readonly complete: (completion: DrawnCompletion, settle: Settle) => AuthoringResult;
  /** Where an Edit that threw, or a plugin that threw while drawing, is reported. */
  readonly report: ObserverErrorReporter;
  /** The asset store and file picker a surface offers where it offers commits; absent, neither. */
  readonly assets?: Pick<Assets, 'store' | 'pick'> | undefined;
  /** A Resource's stored document now, which a Title commit rewrites the Title of. */
  readonly document: (resourceId: ResourceId) => ResourceDocument | undefined;
  /**
   * The drawings whose Map embedding this canvas draws inside, outermost
   * first: a drawing here is embedded in each, so its Claim nests under one
   * they hold (ADR 0142). Empty, or absent, on a canvas drawn in no embedding.
   */
  readonly embeddedIn?: Embedding | undefined;
  /**
   * Run `work` against this canvas's Space as Open Spaces registers it now,
   * holding the Space while it runs, so a source tab that outlived its drawing
   * saves through the Space's registered session (ADR 0198). Absent, `work`
   * runs against this host.
   */
  readonly owning?: (<T>(work: (owner: SpaceOwner) => Promise<T>) => Promise<T>) | undefined;
}

/** What a source tab's Save reads and completes through in its owning Space. */
export type SpaceOwner = Pick<PluginHost, 'document' | 'complete'> & {
  readonly replacementEpoch?: () => number;
  readonly persist?: (unchanged: boolean) => Promise<Refusal | undefined>;
};

/**
 * What a Save completes through in a Space as it is registered now: the
 * drawing canvas's own Authoring while it draws that session, and otherwise
 * the registered composition's.
 */
const registeredOwner = (
  entry: OpenSpace,
  spaces: Pick<OpenSpaces, 'waitForPersistence'>,
  drawn: SpaceSession,
  authoring: Pick<SurfaceAuthoring, 'complete'>,
): SpaceOwner => {
  const session = entry.session;
  return {
    replacementEpoch: () => entry.app.authoring.getState().replacementEpoch,
    persist: async (unchanged) => {
      if (unchanged && canRetry(session.getState().persistence)) session.retry();
      if (await spaces.waitForPersistence(entry.id)) return undefined;
      const { persistence: state, working } = session.getState();
      if (state.kind === 'failed' || state.kind === 'rejected')
        return { refused: describePersistenceFailure(state.failure) };
      if (state.kind === 'refused')
        return { refused: describeAggregateRefusal(state.failure.errors) };
      if (state.kind === 'conflicted')
        return {
          refused: describeSourceSaveRefusal({ code: 'conflicted', title: working.document.title }),
        };
      return { refused: describeSourceSaveRefusal({ code: 'pending' }) };
    },
    document: (resourceId) =>
      session.getState().working.resources.find(({ id }) => id === resourceId)?.document,
    complete:
      session === drawn
        ? (completion, settle) => authoring.complete(completion, settle)
        : (completion, settle) => entry.app.authoring.complete(CANVAS, completion, settle),
  };
};

/**
 * A canvas's `owning`: hold the Space `drawn` belongs to for the length of the
 * work, and run it through that Space's registered composition. Absent off
 * Open Spaces.
 */
export const spaceOwning = (
  spaces: Pick<OpenSpaces, 'hold' | 'waitForPersistence'> | null,
  drawn: SpaceSession,
  authoring: Pick<SurfaceAuthoring, 'complete'>,
): PluginHost['owning'] =>
  spaces === null
    ? undefined
    : async (work) => {
        const held = await spaces.hold(drawn.getState().working.id);
        try {
          return await work(registeredOwner(held.entry, spaces, drawn, authoring));
        } finally {
          void held.release();
        }
      };

/** Who holds a Claim on a drawing's Resource, as that drawing reads it. */
export const claimHolderOf = (chain: ClaimChain, drawing: Drawing): ClaimHolder => {
  if (holds(chain, drawing.key)) return 'this-drawing';
  return heldByAnotherDrawing(chain, drawing) ? 'another-drawing' : 'none';
};

/**
 * The commits a surface's Resource may make, each running only while `live()`
 * answers, and each landing through `complete`: its Title as one ordinary
 * `edited-resource` Edit of the document as it stands, its content as a
 * `changed-content` Edit, its Map content as a `changed-map-content` Edit, and
 * the asset store where the canvas offers one.
 */
function commitsFor(
  host: PluginHost,
  resourceId: ResourceId,
  live: () => Refusal | null,
  complete: PluginHost['complete'],
): PluginCommits {
  const run = (completion: () => DrawnCompletion | undefined): Promise<Answer> => {
    const withdrawn = live();
    if (withdrawn !== null) return Promise.resolve(withdrawn);
    const built = completion();
    if (built === undefined) return Promise.resolve(NOT_FOUND);
    return completeAsAnswer((settle) => complete(built, settle), host.report);
  };
  const retitled = (title: string) => (): DrawnCompletion | undefined => {
    const document = host.document(resourceId);
    if (document === undefined) return undefined;
    return { kind: 'edited-resource', resourceId, document: { ...document, title } };
  };
  const changeMapContent = (content: JsonValue): Promise<Answer> =>
    run(() => ({ kind: 'changed-map-content', resourceId, content }));
  const store = host.assets?.store;
  return {
    title: (next) => run(retitled(next)),
    content: (next) => run(() => ({ kind: 'changed-content', resourceId, content: next })),
    map: changeMapContent,
    store:
      store === undefined
        ? undefined
        : (bytes) => {
            const withdrawn = live();
            return withdrawn === null ? store(bytes) : Promise.resolve(withdrawn);
          },
  };
}

/**
 * A plugin kind's operations on the canvas: bare where the surface offers no
 * commits, and otherwise its commits and a Claim, both withdrawn by the host.
 * While exclusive work runs anywhere the surface is offered nothing, and says
 * so, so it re-renders without what was withdrawn rather than finding out on
 * a press; the decoration is rebuilt whenever the gate publishes.
 */
export function pluginSurfaceOperations(
  kind: ResourceKind,
  resourceId: ResourceId,
  facts: PluginSurfaceFacts,
  host: PluginHost | undefined,
): PluginOperations {
  if (host === undefined) return { kind };
  const builtIn = host.replacementEpoch();
  // Whether the Map this Resource draws holds a source edit, selected or parked.
  const drawsSourceEdit = (chains: readonly ClaimChain[]): boolean =>
    chains.some((held) => embedsEditor(held, host.gate.sourceEdits(), resourceId));
  const sourceEditInside = drawsSourceEdit([host.claims, ...(host.parked ?? host.gate.parked())]);
  const drawn = {
    kind,
    // Said even where nothing is offered, since the plugin still draws the
    // Done that would end its Edit under that source edit (UI-109).
    sourceEditInside,
    epoch: builtIn,
    // Read when called, so a commit kept from an earlier render is withheld
    // once another drawing of the Resource holds a Claim.
    claimHolder: (drawing: symbol) =>
      claimHolderOf(host.gate.getState(), { resource: resourceId, key: drawing }),
    onFailure: (error: Error) => host.report(error),
  };
  const canvasWithdrawn = !offersCommits(facts);
  if (canvasWithdrawn && !(facts.editable && facts.besideNestedEdit)) return drawn;
  if (host.claims.exclusive !== null) return { ...drawn, withdrawn: true };
  // While a Claim is held by drawings that draw some other Resource, this one
  // offers nothing to compete with it (ADR 0064, ADR 0142): its commands come
  // back when that Claim ends. Another drawing of a held Resource is withheld
  // per drawing, by `claimHolder`. A drawing inside a Map embedding whose
  // drawing holds the deepest Claim may nest its own under it, as an Image
  // inside an entered Space may (ADR 0142).
  const embeddedIn = host.embeddedIn ?? [];
  const selectEdit = (drawing: symbol): boolean => host.gate.select(drawing);
  const editClaim = (drawing: symbol, sourceEdit?: true): PluginHostClaim | undefined => {
    const held = host.gate.claim(
      [...embeddedIn, { resource: resourceId, key: drawing }],
      (running) =>
        commitsFor(host, resourceId, () => replaced() ?? (running() ? null : BUSY), admitted),
      sourceEdit,
    );
    if (held === undefined) return undefined;
    return {
      release: () => held.release(),
      exclusively: (work) => held.exclusively(work),
      unmount: () => host.gate.unmount(drawing),
    };
  };
  const replaced = (): Refusal | null => (host.replacementEpoch() === builtIn ? null : GONE);
  // Exclusive work's own commits are admitted past the gate every Space's
  // Authoring asks at `complete`; a plain one is not.
  const admitted: PluginHost['complete'] = (completion, settle) =>
    host.gate.admit(() => host.complete(completion, settle));
  const owning = host.owning ?? (<T>(work: (owner: SpaceOwner) => Promise<T>) => work(host));
  let savedOwnerReplaced = () => false;
  const saveTabSource: SaveTabSource = (base, bytes) =>
    owning(async (owner) => {
      const epoch = owner.replacementEpoch?.();
      const ownerReplaced = () => owner.replacementEpoch?.() !== epoch;
      const afterWait = () =>
        ownerReplaced() ? GONE : owner.document(resourceId) === undefined ? NOT_FOUND : undefined;
      const document = owner.document(resourceId);
      if (document === undefined) return NOT_FOUND;
      const content = document.content;
      const source = sourceContentSchema.safeParse(content);
      if (!source.success || source.data.url !== base)
        return { refused: describeAuthoringRefusal({ code: 'source-changed' }) };
      if (replaced() !== null) return GONE;
      if (host.gate.exclusiveRunning()) return BUSY;
      if (bytes === undefined) {
        const failure = await owner.persist?.(true);
        savedOwnerReplaced = ownerReplaced;
        return failure ?? afterWait() ?? base;
      }
      const stored = await host.assets?.store?.(bytes);
      if (stored === undefined)
        return {
          refused: describeSourceSaveRefusal({ code: 'storage-unavailable' }),
        };
      if (!isStoredAsset(stored)) return stored;
      if (ownerReplaced() || replaced() !== null) return GONE;
      const result = await completeAsAnswer(
        (settle) =>
          owner.complete(
            {
              kind: 'saved-source',
              resourceId,
              url: stored,
              expectedContent: content,
            },
            settle,
          ),
        host.report,
      );
      if (result !== 'completed' && result !== 'unchanged') return result;
      const failure = await owner.persist?.(result === 'unchanged');
      savedOwnerReplaced = ownerReplaced;
      return failure === undefined ? (afterWait() ?? stored) : { ...failure, workingUrl: stored };
    });
  const mapId = host.mapId;
  const openTabPlacement = (): Promise<Answer> => {
    if (mapId === undefined) return Promise.resolve('unchanged');
    if (replaced() !== null) return Promise.resolve(GONE);
    return owning(async (owner) => {
      if (savedOwnerReplaced() || replaced() !== null) return GONE;
      const result = await completeAsAnswer(
        (settle) => owner.complete({ kind: 'opened-after-source-save', mapId, resourceId }, settle),
        host.report,
      );
      if (result !== 'completed' && result !== 'unchanged') return result;
      return (await owner.persist?.(result === 'unchanged')) ?? result;
    });
  };
  if (
    facts.besideNestedEdit &&
    (canvasWithdrawn || claimedElsewhere(host.claims, resourceId)) &&
    !host.gate.editingSource()
  )
    return { ...drawn, saveTabSource, openTabPlacement, selectEdit };
  if (
    (canvasWithdrawn && holdsNested(host.claims)) ||
    (claimedElsewhere(host.claims, resourceId) && !nestsUnderDeepest(host.claims, embeddedIn))
  ) {
    // A source edit held by a drawing can transfer its Claim. Source tabs
    // take no Claim (ADR 0198).
    return host.gate.editingSource()
      ? { ...drawn, claimSourceEdit: (drawing) => editClaim(drawing, true), selectEdit }
      : drawn;
  }
  const plain = commitsFor(
    host,
    resourceId,
    () => replaced() ?? (host.gate.exclusiveRunning() ? BUSY : null),
    host.complete,
  );
  // Closing the embedding would unmount a drawing that owns a source-edit
  // Claim. Recheck at commit time in case the drawing claimed it later.
  const plainMap = plain.map;
  const commitMap =
    plainMap === undefined || sourceEditInside
      ? undefined
      : (content: JsonValue): Promise<Answer> =>
          drawsSourceEdit([host.gate.getState(), ...host.gate.parked()])
            ? Promise.resolve(EDIT_INSIDE)
            : plainMap(content);
  const claim = (drawing: symbol, options?: ClaimOptions): PluginHostClaim | undefined =>
    editClaim(drawing, options?.sourceEdit);
  const pickFiles = host.assets?.pick;
  const pick =
    pickFiles === undefined
      ? undefined
      : (accept: string): Promise<File[]> =>
          host.gate.exclusiveRunning() || host.replacementEpoch() !== builtIn
            ? Promise.resolve([])
            : pickFiles(accept);
  return {
    ...drawn,
    saveTabSource,
    openTabPlacement,
    commitTitle: plain.title,
    commitContent: plain.content,
    commitMap,
    commitStore: plain.store,
    pick,
    claim,
    selectEdit,
  };
}
