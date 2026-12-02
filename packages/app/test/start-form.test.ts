import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { newSpaceFolder } from '../src/components/start-form';
import { spaceFolderName } from '../src/space-folder-name';

/** The cases the shell's `folder_name` is held to as well, read as its tests read them. */
const cases = z
  .array(z.object({ name: z.string(), folder: z.string() }))
  .parse(
    JSON.parse(
      readFileSync(
        fileURLToPath(
          new URL(
            '../../desktop/src-tauri/src/new_space_folder/folder_names.json',
            import.meta.url,
          ),
        ),
        'utf8',
      ),
    ),
  );

describe('the folder New Space names', () => {
  it('is the name as the shell makes it a folder name, case by case', () => {
    for (const { name, folder } of cases) {
      expect(spaceFolderName(name), JSON.stringify(name)).toBe(folder);
    }
  });

  it('goes in the Location, with one separator between them', () => {
    const form = { name: 'Q3/Q4 Review', separator: '/' };
    expect(newSpaceFolder({ ...form, location: '/Users/ada/Documents' })).toBe(
      '/Users/ada/Documents/q3-q4-review',
    );
    expect(newSpaceFolder({ ...form, location: '/' })).toBe('/q3-q4-review');
  });
});
