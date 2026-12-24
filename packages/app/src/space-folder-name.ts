/** Characters a folder name leaves out without separating words there. */
const APOSTROPHES = new Set(["'", '\u2019']);

/** A letter or digit, as Rust's `char::is_alphabetic` and `is_numeric` read one. */
const KEPT = /^[\p{Alphabetic}\p{N}]$/u;

/** A combining mark, such as an accent or a vowel sign. */
const MARK = /^\p{M}$/u;

/** Combining marks that draw nothing, such as an emoji variation selector. */
const INVISIBLE_MARKS = /(?=\p{M})\p{Default_Ignorable_Code_Point}/gu;

/**
 * The folder name New Space gives a Space named `name` (ADR 0188, ADR 0201):
 * the name in lower case, then in Unicode Normalization Form C, its letters and
 * digits kept with the combining marks that follow them, apostrophes and
 * invisible marks dropped, and each run of anything else between two kept characters made one `-`. The
 * shell decides the folder by the same rule (`folder_name` in
 * `packages/desktop/src-tauri/src/new_space_folder.rs`); this previews it, and
 * both are held to `new_space_folder/folder_names.json`.
 */
export function spaceFolderName(name: string): string {
  let folder = '';
  let separated = false;
  const composed = name.toLowerCase().replace(INVISIBLE_MARKS, '').normalize('NFC');
  for (const character of composed) {
    if (APOSTROPHES.has(character)) continue;
    const marksKept = MARK.test(character) && !separated && folder !== '';
    if (KEPT.test(character) || marksKept) {
      if (separated && folder !== '') folder += '-';
      separated = false;
      folder += character;
    } else {
      separated = true;
    }
  }
  return folder;
}
