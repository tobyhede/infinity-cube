import { describe, expect, it } from 'vitest';
import type { Answer, AssetRef } from '../src/domain';
import type { Claim, ClaimOptions } from '../src/view';
import { createSourceEdit, type SourceEditOffer } from '../src/view/source-edit';

const TEXT_REF: AssetRef = '/assets/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const SAVED_REF: AssetRef = '/assets/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA';

interface Content {
  readonly url: AssetRef;
  readonly note: string;
}
interface MapContent {
  readonly open: boolean;
  readonly tint: string;
}

const BUSY = 'Another change is still being made. Try again when it ends.';
const UNSAVED = 'The note could not be saved.';

/** A promise settled from outside, for a store or commit a test answers when it chooses. */
function pending<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: Error) => void = () => undefined;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** Let every promise callback already queued run. */
const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
};

/** A running edit over a surface that records what it was asked, every capability offered. */
function surface(
  over: Partial<SourceEditOffer<Content, MapContent>> = {},
  words: { readonly opensOnSave?: boolean } = {},
) {
  const taken: (ClaimOptions | undefined)[] = [];
  const stored: Blob[] = [];
  const committed: Content[] = [];
  const mapped: MapContent[] = [];
  const said: (string | null)[] = [];
  const remembered: [string, string][] = [];
  let released = 0;
  const claim: Claim = {
    release: () => {
      released += 1;
    },
  };
  let ports: SourceEditOffer<Content, MapContent> = {
    content: { url: TEXT_REF, note: 'kept' },
    map: { open: true, tint: 'warm' },
    commitContent: (next) => {
      committed.push(next);
      return Promise.resolve<Answer>('completed');
    },
    commitMap: (next) => {
      mapped.push(next);
      return Promise.resolve<Answer>('completed');
    },
    store: (bytes) => {
      stored.push(bytes);
      return Promise.resolve(SAVED_REF);
    },
    claim: (options) => {
      taken.push(options);
      return claim;
    },
    sized: true,
    ...over,
  };
  const edit = createSourceEdit<Content, MapContent>(
    { mediaType: 'text/x-note', unsaved: UNSAVED, opensOnSave: words.opensOnSave ?? false },
    {
      offered: ports,
      remember: (url, text) => remembered.push([url, text]),
      say: (refusal) => said.push(refusal),
    },
  );
  let changes = 0;
  edit.subscribe(() => {
    changes += 1;
  });
  return {
    edit,
    taken,
    stored,
    committed,
    mapped,
    said,
    remembered,
    released: () => released,
    changes: () => changes,
    hand: (next: Partial<SourceEditOffer<Content, MapContent>>) => {
      ports = { ...ports, ...next };
      edit.offer(ports);
    },
  };
}

describe('beginning a source edit', () => {
  it('runs no edit until one begins', () => {
    expect(surface().edit.state()).toBeNull();
  });

  it('takes its Claim at once where an Edit size is stored, measured against the text with `\\n` endings', () => {
    const { edit, taken, said, changes } = surface();
    edit.begin('One\r\nTwo');
    expect(edit.state()).toEqual({
      draft: 'One\r\nTwo',
      base: 'One\nTwo',
      saving: false,
      claimed: true,
    });
    expect(taken).toEqual([{ editor: {} }]);
    expect(said).toEqual([null]);
    expect(changes()).toBe(1);
  });

  it('says busy and begins nothing where its Claim is refused', () => {
    const { edit, said } = surface({ claim: () => undefined });
    edit.begin('Old');
    expect(edit.state()).toBeNull();
    expect(said).toEqual([BUSY]);
  });

  it.each(['commitContent', 'store', 'claim'] as const)(
    'begins nothing on a surface that offers no %s',
    (capability) => {
      const { edit, said } = surface({ [capability]: undefined });
      edit.begin('Old');
      expect(edit.state()).toBeNull();
      expect(said).toEqual([]);
    },
  );

  it('keeps the running edit when asked to begin another', () => {
    const { edit, taken } = surface();
    edit.begin('Old');
    edit.type('Draft');
    edit.begin('Other');
    expect(edit.state()?.draft).toBe('Draft');
    expect(taken).toHaveLength(1);
  });

  it('waits for the editor’s size before taking its Claim where no Edit size is stored', () => {
    const { edit, taken } = surface({ sized: false });
    edit.begin('Old');
    expect(edit.state()?.claimed).toBe(false);
    expect(taken).toEqual([]);
    edit.claimSized({ width: 400, height: 300 });
    expect(edit.state()?.claimed).toBe(true);
    expect(taken).toEqual([{ editor: { suggestedSize: { width: 400, height: 300 } } }]);
  });

  it('keeps its Claim when the editor suggests another size before the view updates', () => {
    const { edit, hand, released, said, taken } = surface({ sized: false });
    edit.begin('Old');
    edit.claimSized({ width: 400, height: 300 });
    hand({ claim: () => undefined });
    edit.claimSized({ width: 420, height: 320 });
    expect(edit.state()?.claimed).toBe(true);
    expect(taken).toHaveLength(1);
    expect(released()).toBe(0);
    expect(said).toEqual([null]);
  });

  it('ends the edit, saying busy, where the Claim taken with its size is refused', () => {
    const { edit, said, hand } = surface({ sized: false });
    edit.begin('Old');
    hand({ claim: () => undefined });
    edit.claimSized({ width: 400, height: 300 });
    expect(edit.state()).toBeNull();
    expect(said).toEqual([null, BUSY]);
  });

  it('takes no Claim for a size that arrives when no edit runs', () => {
    const { edit, taken } = surface({ sized: false });
    edit.claimSized({ width: 400, height: 300 });
    expect(taken).toEqual([]);
  });
});

describe('the draft of a source edit', () => {
  it('keeps what is typed, telling its listeners, and stops telling one that unsubscribes', () => {
    const { edit } = surface();
    let heard = 0;
    const unsubscribe = edit.subscribe(() => {
      heard += 1;
    });
    edit.begin('Old');
    edit.type('New');
    expect(edit.state()?.draft).toBe('New');
    expect(heard).toBe(2);
    unsubscribe();
    edit.type('Newer');
    expect(heard).toBe(2);
  });

  it('answers the same state until it changes', () => {
    const { edit } = surface();
    edit.begin('Old');
    expect(edit.state()).toBe(edit.state());
  });

  it('keeps nothing typed when no edit runs', () => {
    const { edit, changes } = surface();
    edit.type('New');
    expect(edit.state()).toBeNull();
    expect(changes()).toBe(0);
  });
});

describe('leaving a source edit', () => {
  it('Cancels by ending the edit, releasing its Claim and clearing what was said', () => {
    const { edit, said, released } = surface();
    edit.begin('Old');
    edit.type('New');
    edit.cancel();
    expect(edit.state()).toBeNull();
    expect(released()).toBe(1);
    expect(said).toEqual([null, null]);
  });

  it('Escapes as Cancel does, but not while a Save is under way', async () => {
    const storing = pending<AssetRef>();
    const { edit, released } = surface({ store: () => storing.promise });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    edit.escape();
    expect(edit.state()?.saving).toBe(true);
    storing.resolve(SAVED_REF);
    await settled();
    edit.begin('New');
    edit.escape();
    expect(edit.state()).toBeNull();
    expect(released()).toBe(2);
  });

  it('releases its Claim once when its drawing is dropped, keeping it released', () => {
    const { edit, released } = surface();
    edit.begin('Old');
    edit.drop();
    edit.drop();
    edit.cancel();
    expect(released()).toBe(1);
  });
});

describe('saving a source edit', () => {
  it('stores the draft with `\\n` endings as its media type, commits its URL over the latest content, and ends', async () => {
    const { edit, stored, committed, remembered, said, released, hand } = surface();
    edit.begin('Old');
    edit.type('New\r\ntext');
    hand({ content: { url: TEXT_REF, note: 'changed meanwhile' } });
    edit.save();
    expect(edit.state()?.saving).toBe(true);
    await settled();
    expect(await stored[0]?.text()).toBe('New\ntext');
    expect(stored[0]?.type).toBe('text/x-note');
    expect(committed).toEqual([{ url: SAVED_REF, note: 'changed meanwhile' }]);
    expect(remembered).toEqual([[SAVED_REF, 'New\ntext']]);
    expect(edit.state()).toBeNull();
    expect(released()).toBe(1);
    expect(said).toEqual([null, null, null]);
  });

  it('stores nothing and ends for a draft that is its base text', () => {
    const { edit, stored, released } = surface();
    edit.begin('One\r\nTwo');
    edit.save();
    expect(edit.state()).toBeNull();
    expect(stored).toEqual([]);
    expect(released()).toBe(1);
  });

  it('Saves nothing before its Claim is taken, or while a Save is under way', async () => {
    const storing = pending<AssetRef>();
    let stores = 0;
    const { edit } = surface({
      sized: false,
      store: () => {
        stores += 1;
        return storing.promise;
      },
    });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    expect(stores).toBe(0);
    edit.claimSized({ width: 1, height: 1 });
    edit.save();
    edit.save();
    expect(stores).toBe(1);
    storing.resolve(SAVED_REF);
    await settled();
  });

  it('keeps the draft and its Claim, saying why, where the store is refused', async () => {
    const { edit, committed, said, released } = surface({
      store: () => Promise.resolve({ refused: 'Too large.' }),
    });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    await settled();
    expect(edit.state()).toEqual({ draft: 'New', base: 'Old', saving: false, claimed: true });
    expect(committed).toEqual([]);
    expect(said.at(-1)).toBe('Too large.');
    expect(released()).toBe(0);
  });

  it('clears a Save refusal when saving the base text ends the edit without Opening', async () => {
    const { edit, said, released } = surface({
      store: () => Promise.resolve({ refused: 'Too large.' }),
    });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    await settled();
    expect(said.at(-1)).toBe('Too large.');

    edit.type('Old');
    edit.save();
    expect(edit.state()).toBeNull();
    expect(released()).toBe(1);
    expect(said.at(-1)).toBeNull();
  });

  it('keeps the draft, saying why, where the content commit is refused', async () => {
    const { edit, said } = surface({
      commitContent: () => Promise.resolve({ refused: 'Read-only.' }),
    });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    await settled();
    expect(edit.state()).toEqual({ draft: 'New', base: 'Old', saving: false, claimed: true });
    expect(said.at(-1)).toBe('Read-only.');
  });

  it('keeps the draft with Save offered again, in the plugin’s words, where the store fails outright', async () => {
    const { edit, said } = surface({ store: () => Promise.reject(new Error('offline')) });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    await settled();
    expect(edit.state()).toEqual({ draft: 'New', base: 'Old', saving: false, claimed: true });
    expect(said.at(-1)).toBe(UNSAVED);
  });

  it('keeps editing what was typed while a Save ran, measured against the text saved', async () => {
    const storing = pending<AssetRef>();
    const { edit, released } = surface({ store: () => storing.promise });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    edit.type('Newer');
    storing.resolve(SAVED_REF);
    await settled();
    expect(edit.state()).toEqual({ draft: 'Newer', base: 'New', saving: false, claimed: true });
    expect(released()).toBe(0);
  });
});

describe('a Save that opens (ADR 0191)', () => {
  const closedMap = { open: false, tint: 'warm' };

  it('commits Open over the latest Map content once the text is committed and the edit has ended', async () => {
    const { edit, mapped, committed } = surface({ map: closedMap }, { opensOnSave: true });
    edit.begin('Old');
    edit.type('New');
    edit.save();
    await settled();
    expect(committed).toHaveLength(1);
    expect(mapped).toEqual([{ open: true, tint: 'warm' }]);
    expect(edit.state()).toBeNull();
  });

  it('commits no Open where it is already Open, or the surface offers no Map commit', async () => {
    const open = surface({}, { opensOnSave: true });
    open.edit.begin('Old');
    open.edit.type('New');
    open.edit.save();
    await settled();
    expect(open.mapped).toEqual([]);
    const unoffered = surface({ map: closedMap, commitMap: undefined }, { opensOnSave: true });
    unoffered.edit.begin('Old');
    unoffered.edit.type('New');
    unoffered.edit.save();
    await settled();
    expect(unoffered.edit.state()).toBeNull();
  });

  it('ends an unchanged edit, then commits Open and says its refusal', async () => {
    const { edit, said, stored } = surface(
      { map: closedMap, commitMap: () => Promise.resolve({ refused: 'No room.' }) },
      { opensOnSave: true },
    );
    edit.begin('Old');
    edit.save();
    expect(edit.state()).toBeNull();
    await settled();
    expect(stored).toEqual([]);
    expect(said.at(-1)).toBe('No room.');
  });

  it('says nothing where committing Open fails outright', async () => {
    const { edit, said } = surface(
      { map: closedMap, commitMap: () => Promise.reject(new Error('offline')) },
      { opensOnSave: true },
    );
    edit.begin('Old');
    edit.type('New');
    edit.save();
    await settled();
    expect(edit.state()).toBeNull();
    expect(said.at(-1)).toBeNull();
  });

  it('commits no Open where the text was refused, or more was typed while the Save ran', async () => {
    const refused = surface(
      { map: closedMap, commitContent: () => Promise.resolve({ refused: 'Read-only.' }) },
      { opensOnSave: true },
    );
    refused.edit.begin('Old');
    refused.edit.type('New');
    refused.edit.save();
    await settled();
    expect(refused.mapped).toEqual([]);
    expect(refused.said.at(-1)).toBe('Read-only.');

    const storing = pending<AssetRef>();
    const typed = surface({ map: closedMap, store: () => storing.promise }, { opensOnSave: true });
    typed.edit.begin('Old');
    typed.edit.type('New');
    typed.edit.save();
    typed.edit.type('Newer');
    storing.resolve(SAVED_REF);
    await settled();
    expect(typed.mapped).toEqual([]);
  });
});
