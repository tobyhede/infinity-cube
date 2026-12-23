# A new Space's folder is its name made URL-friendly

Status: accepted
Date: 2026-12-02
Refines: 0171
Refined by: 0190, 0201
Related: 0124, 0167

ADR 0171 has New Space write the folder `<location>/<name>`, so the name a person types is both the Space's Title and its folder's name. A Title is written for people: `A Space with a long descriptive name`, `Q3/Q4 review`, `Ada's notes`. As a folder name, that means spaces and capitals in every path a person types, copies into a terminal, puts in a URL or commits to a repository. It also means New Space refuses ordinary Titles: a `/` is refused on every platform, and `:` or a trailing dot is refused on Windows. The person then has to change their Title to suit the file system.

## The decision

- **The folder is the name made URL-friendly.** New Space writes the Aggregate directory `<location>/<folder name>`. The folder name is the name in lower case, with letters and digits kept, apostrophes dropped, and each run of other characters between two kept characters replaced by one `-`. So `A Space with a long descriptive name` becomes `a-space-with-a-long-descriptive-name`, `Q3/Q4 review` becomes `q3-q4-review`, and `Ada's notes` becomes `adas-notes`. Letters and digits are Unicode's, so `Café Crème` becomes `café-crème` and `東京 2026` becomes `東京-2026`. A name in any script keeps its words instead of being emptied.
- **The Title is the name as typed.** The Meta Space is still titled with the name, unchanged.
- **The form shows the folder before anything is written.** The line under Location names `<location>/<folder name>` as the name is typed. The page works out the folder name by the same rule as the shell. The shell's result is the one that counts, and a shared list of cases tests both.
- **A name is refused only when it gives no usable folder name.** A name with no letter or digit has an empty folder name and is refused on Name. On Windows, a folder name that Windows reserves for a device, such as `con`, is still refused. Separators, the characters Windows forbids, and a trailing dot or space can no longer appear in a folder name. So the rules that refused them go, along with their codes (`not-a-folder-name`, `forbidden-character`, `trailing-dot-or-space`). The new code is `no-letters-or-digits`.
- **Collisions are decided on the folder name and refused.** A folder that holds anything but dot-entries, or a file with the folder name, is refused on Name as before. The refusal names the folder, not the Title. Two names with the same folder name, such as `My Space` and `my space!`, collide. The default name is the first of `Untitled Space`, `Untitled Space 2`, … whose folder (`untitled-space`, `untitled-space-2`, …) is free.

## Why

- **A Title should not have to suit the file system.** Any Title with a letter or digit now makes a Space.
- **Paths stay easy to type and share.** Lower case with dashes needs no quoting in a shell, no percent-encoding of spaces in a URL, and behaves the same on file systems that ignore case and those that do not.
- **The person still sees where their Space goes.** ADR 0124's protection holds: the folder is shown and chosen before anything is written.

## Rejected

- **Pick the next free folder (`my-space-2`) on a collision without asking.** The person no longer types the folder name, so this is tempting. But the preview would name a folder that is not the one written unless the page checked the disk while the person typed. Refusing keeps the preview honest. The person changes one word.
- **Change only ASCII characters, and drop or transliterate the rest.** Dropping empties names written in other scripts. Transliterating needs a table that the shell and the page would both have to carry and keep the same. Lower-casing Unicode letters keeps both rules small.
- **A separate Folder field.** It adds a field to a form ADR 0171 kept to two, and brings back the question of what to do when the folder and the Title disagree.
- **Keep the name as the folder and only show a warning.** That still leaves spaces in every path and still refuses `/`.

## Consequences

- Storage ST-131 and UI-111 name `<location>/<folder name>` and the new code. `new_space_folder.rs` › `folder_name` is the rule, and `packages/app/src/space-folder-name.ts` › `spaceFolderName` previews it. Both are tested against `new_space_folder/folder_names.json`.
- A Space window is titled by its Meta Space's Title, not its folder's name, so a new Space's window reads `Untitled Space`, not `untitled-space`. The title follows a rename. A folder, SQLite file or database whose Title can't be read falls back to its name.
- Spaces already written under folders named with their Titles still open as they did. Nothing renames them.
