/** Characters a folder name leaves out without separating words there. */
const APOSTROPHES = new Set(["'", '\u2019']);

/** A letter or digit, as Rust's `char::is_alphabetic` and `is_numeric` read one. */
const KEPT = /^[\p{Alphabetic}\p{N}]$/u;

/**
 * The folder name New Space gives a Space named `name` (ADR 0188): the name
 * in Unicode Normalization Form C (Storage ST-131), so a letter and a separate
 * accent mark are read as the one accented letter where Unicode has a single
 * character for the pair, then in lower case, its letters and digits kept,
 * apostrophes dropped, and each run of anything else between two kept
 * characters made one `-`. The shell decides the folder by the same rule
 * (`folder_name` in
 * `packages/desktop/src-tauri/src/new_space_folder.rs`); this previews it,
 * and both are held to `new_space_folder/folder_names.json`.
 */
export function spaceFolderName(name: string): string {
  let folder = '';
  let separated = false;
  for (const character of name.normalize('NFC').toLowerCase()) {
    if (APOSTROPHES.has(character)) continue;
    if (KEPT.test(character)) {
      if (separated && folder !== '') folder += '-';
      separated = false;
      folder += character;
    } else {
      separated = true;
    }
  }
  return folder;
}
