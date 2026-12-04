import type { JsonValue } from '@project/core';
import { describe, expect, it } from 'vitest';
import { describeNotCreated } from '../src/start-refusal';
import { tauriStartShell, type NotCreated } from '../src/start-shell';

const AT = { location: '/Users/ada/Documents', separator: '/', name: 'Untitled Space' };

/** `answer` as the page reads it from the shell's Create Space. */
async function fromShell(answer: JsonValue): Promise<NotCreated> {
  const read = await tauriStartShell({ invoke: () => Promise.resolve(answer) }).createSpace(
    AT.location,
    AT.name,
  );
  if (read === null) throw new Error('the shell answered that the Space opened');
  return read;
}

describe('the Start window’s sentences for Create Space', () => {
  it('shows a file holding the folder name on Name, naming the Location’s last folder and the folder', () => {
    expect(describeNotCreated({ of: 'name', rule: 'taken-by-a-file' }, AT)).toEqual({
      place: 'name',
      sentence: 'Documents already has a file called “untitled-space”. Choose another name.',
      detail: null,
      openFolder: null,
    });
  });

  it('words a name with no letter or digit by whether anything was typed, on Name', async () => {
    const refused = await fromShell({ of: 'name', rule: 'no-letters-or-digits' });
    const cases: readonly [string, string][] = [
      ['', 'Give your Space a name.'],
      ['   ', 'Give your Space a name.'],
      ['..', 'A name needs a letter or a number, to name its folder. Add a word.'],
      ['?! /', 'A name needs a letter or a number, to name its folder. Add a word.'],
    ];
    for (const [name, sentence] of cases) {
      expect(describeNotCreated(refused, { ...AT, name })).toEqual({
        place: 'name',
        sentence,
        detail: null,
        openFolder: null,
      });
    }
  });

  it('words a folder name Windows reserves on Name, quoting the folder, then what to do', async () => {
    const words = describeNotCreated(await fromShell({ of: 'name', rule: 'reserved' }), {
      ...AT,
      name: 'CON',
    });
    expect(words).toEqual({
      place: 'name',
      sentence: 'Windows keeps “con” for a device. Add a word to the name, or choose another.',
      detail: null,
      openFolder: null,
    });
  });

  it('shows a folder that holds files on Name, naming the Location’s last folder and the folder', () => {
    expect(describeNotCreated({ of: 'folder' }, AT)).toEqual({
      place: 'name',
      sentence:
        'Documents already has a folder called “untitled-space” with files in it. Choose another name.',
      detail: null,
      openFolder: null,
    });
  });

  it('shows each cause another Location fixes on Location, with the system’s words as detail', () => {
    const at = { location: '/Volumes/Archive/', separator: '/', name: 'Untitled Space 3' };
    const cases: readonly [NotCreated, string, string][] = [
      [
        { of: 'no-permission', detail: 'Permission denied (os error 13)' },
        'You can’t create folders in Archive. Choose another path.',
        'Permission denied (os error 13)',
      ],
      [
        { of: 'read-only', detail: 'Read-only file system (os error 30)' },
        'Archive is read-only. Choose another path.',
        'Read-only file system (os error 30)',
      ],
      [
        { of: 'location-gone', detail: 'Not a directory (os error 20)' },
        'Archive can’t be found. It may have been moved, or its disk removed. Choose another path.',
        'Not a directory (os error 20)',
      ],
    ];
    for (const [notCreated, sentence, detail] of cases) {
      expect(describeNotCreated(notCreated, at)).toEqual({
        place: 'location',
        sentence,
        detail,
        openFolder: null,
      });
    }
  });

  it('names a Location with no last folder in full', () => {
    expect(
      describeNotCreated(
        { of: 'read-only', detail: 'd' },
        { location: 'C:\\', separator: '\\', name: 'Deck' },
      ).sentence,
    ).toBe('C:\\ is read-only. Choose another path.');
  });

  it('says part of the Space is left in its folder only when it is, and what to do either way', () => {
    const notice = (notCreated: NotCreated) => describeNotCreated(notCreated, AT);
    expect(notice({ of: 'disk-full', detail: 'No space left', kept: false })).toEqual({
      place: 'notice',
      sentence: 'The disk is full, so the Space wasn’t created. Free up some space and try again.',
      detail: 'No space left',
      openFolder: null,
    });
    expect(notice({ of: 'disk-full', detail: 'No space left', kept: true }).sentence).toBe(
      'The disk is full, so the Space wasn’t finished. Part of it is in the folder “untitled-space”. Free up some space and choose another name.',
    );
    expect(notice({ of: 'failed', detail: 'Input/output error', kept: false })).toEqual({
      place: 'notice',
      sentence: 'The Space couldn’t be created. Try again, or choose another name or path.',
      detail: 'Input/output error',
      openFolder: null,
    });
    expect(notice({ of: 'failed', detail: 'Input/output error', kept: true }).sentence).toBe(
      'The Space couldn’t be finished. Part of it is in the folder “untitled-space”. Choose another name or path.',
    );
  });

  it('offers to open the folder of a Space written and not opened', () => {
    expect(
      describeNotCreated(
        {
          of: 'not-opened',
          folder: '/Users/ada/Documents/untitled-space',
          detail: 'Could not open it',
        },
        AT,
      ),
    ).toEqual({
      place: 'notice',
      sentence: 'The Space was created but couldn’t be opened.',
      detail: 'Could not open it',
      openFolder: '/Users/ada/Documents/untitled-space',
    });
  });
  it('words a written Space whose folder went before Open Folder… as the shell said, with no Open Folder…', () => {
    expect(
      describeNotCreated(
        {
          of: 'created-gone',
          folder: '/Users/ada/Documents/untitled-space',
          reason: 'This folder holds no Space.',
        },
        AT,
      ),
    ).toEqual({
      place: 'notice',
      sentence:
        'This folder holds no Space. Create the Space again, or choose another name or path.',
      detail: null,
      openFolder: null,
    });
  });
});
