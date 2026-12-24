# A folder name keeps the marks that belong to its letters

Status: proposed
Date: 2026-12-24
Refines: 0188
Related: 0124

ADR 0188 makes a new Space's folder from its name, keeping letters and digits and turning every other run of characters into one `-`. A combining mark, such as an accent, a virama or a nukta, is often neither a letter nor a digit, so the rule splits the word that holds it. The same `Café` stored as `e` followed by a separate accent gave `cafe-`, and `हिन्दी` lost its virama to a `-`.

## The decision

- **A combining mark that follows a kept character is kept.** A combining mark is a character in Unicode's general category M. One that follows no kept character, at the start of a name or after a separator, is treated as ADR 0188 treats any other character.
- **An invisible combining mark is dropped, without separating words.** These are the marks Unicode also lists as `Default_Ignorable_Code_Point`, such as the emoji variation selector U+FE0F and the combining grapheme joiner U+034F. They are dropped before the name is composed.
- **The name is put in lower case, then converted to Unicode Normalization Form C (NFC).** A letter and a separate mark become the one accented letter where Unicode has one, so the two ways of typing a name give one folder. Lower case comes first because some accented letters have a single character only in lower case, such as `ǰ`.
- **The Title is the name as typed, and folders already written keep their names.**

## Why

- **A word stays one word.** NFC alone joins only the pairs Unicode has a character for, and takes a few characters, such as `क़` (U+0958), apart into a letter and a mark. Keeping marks covers both.
- **Two folders should not look the same and differ underneath.** NFC gives the composed and decomposed forms of a name the same bytes, and dropping invisible marks keeps out characters nobody can see.

## Rejected

- **Compose without keeping marks.** Scripts that write vowels or consonant changes as marks still split, and the characters NFC takes apart begin to split.
- **Compose only the pairs that do not take a character apart.** It needs a composition table of our own, the same in the shell and the page, and still splits marks that have no composed form.
- **Also keep the zero-width joiner and non-joiner.** A folder name would hold characters nobody can see, so two folders could look identical. They remain separators, so `می‌روم` becomes `می-روم`.

## Consequences

- A folder name can hold combining marks: `İstanbul` becomes `i̇stanbul`, whose `i` carries a combining dot.
- `new_space_folder.rs` › `folder_name` and `packages/app/src/space-folder-name.ts` › `spaceFolderName` hold the rule, both tested against `new_space_folder/folder_names.json`.
