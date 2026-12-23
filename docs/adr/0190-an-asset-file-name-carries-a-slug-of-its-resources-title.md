# An asset file's name carries a slug of its Resource's Title

Status: accepted
Date: 2026-12-04
Refines: 0118, 0142, 0188
Related: 0119, 0155, 0156, 0158

ADR 0142 made every file a Resource uses an asset, named `assets/<hash>.<ext>` by the SHA-256 of its bytes. A Markdown Resource's text is now a file such as `assets/Xk3_q…9aQ.md`. In an exported directory, a file browser or a git diff, nothing says which Resource a file belongs to: to find the text of the Resource titled `Meeting notes`, a person opens its Resource file, reads the URL and looks for the hash. ADR 0142 rejected readable asset names because an asset overwritten under one name changes nothing an Edit compares, so a revision would not protect it. That reason holds against a name that replaces the hash. It does not hold against a name that keeps the hash and adds to it.

## The decision

- **An asset's file name is `<slug>.<hash>.<ext>`.** For example `assets/meeting-notes.Xk3_q…9aQ.md`. The hash and the extension are as ST-34 has them. The URL stays `/assets/<hash>`, Resource content and Map content are unchanged, and the asset store is unchanged. Only the file name in an Aggregate directory changes.
- **The slug is the Title of the Resource that refers to the asset, made URL-friendly by ADR 0188's rule.** The Title is first converted to Unicode Normalization Form C (NFC). Then: lower case, Unicode letters and digits kept, apostrophes dropped, and each run of other characters between two kept characters replaced by one `-`. A slug therefore never holds a `.`, and neither does a hash, so the parts of a name are found by splitting on `.`.
- **A slug is at most 64 bytes of UTF-8.** A longer one is cut at its last `-` within 64 bytes, or, when it has none, at its last whole character within 64 bytes, and never ends in `-`. File systems allow about 255 bytes per name, the hash and extension take about 50, and a limit in characters would let a slug in a script of 3-byte characters pass 255.
- **The NFC conversion is part of ADR 0188's rule, so New Space folder names get it too.** An accented letter can be stored as one character or as a letter followed by a separate mark. The rule keeps letters and digits and a separate mark is neither, so without the conversion `Café Crème` gives `café-crème` from one form and `cafe-cre-me` from the other. The Title is stored as typed, and folders already created keep their names.
- **Some assets keep the name `<hash>.<ext>`.** Each test of a slug is of the slug after the cap:
  - the slug is empty, because the Title has no letter or digit;
  - the Resources that refer to the asset do not all give the same slug;
  - the slug is itself a well-formed hash by the test Import applies (`crates/intake` › `is_asset_hash`: 43 characters of base64url, the last one of `AEIMQUYcgkosw048`), which would read as the hash of a name with no slug;
  - the slug is a name Windows reserves for a device, as ADR 0188 refuses it for a folder (`new_space_folder.rs` › `is_reserved_on_windows`: `con`, `nul`, `com1`, `lpt1` and the rest), on every platform, so one Aggregate has the same names everywhere;
  - the file has no extension;
  - the slugged name would be longer than 230 bytes, which only a long extension can cause. File systems allow about 255 bytes per name, and Export writes through a temporary file whose name is up to 25 bytes longer (`.<name>.<number>.export-write`).
- **Every asset a Resource refers to takes a slug, of every kind.** Images, Mermaid source and Markdown text alike, so no kind is named in the host (ADR 0128). A reference in Map content counts as a reference from the Resource whose Map entry holds it, whichever Space that Map belongs to.
- **The Resources that decide a slug are all those in the Aggregate that refer to the asset.** `assets/` serves the whole Aggregate, so two Resources in different Spaces can share one file. When their slugs agree the file takes it. When they differ the file keeps the hash-only name, so a file is never named after one Resource while another with a different Title uses it.
- **Export works out each name fresh on every write.** It keeps the extension of a file already there (ST-34) and nothing else of its name. A file Export has no bytes to write for (a referenced asset the store does not hold, and the asset of zero bytes) keeps its whole name (ST-60), whatever the Title. Changing a Title renames its asset file, a hash-only file written before this decision is renamed to its slugged name, and a slug renamed by hand is renamed back. Apart from a kept extension and a kept file, which come from what the directory already holds, a directory's names depend on the Aggregate alone, as ST-35 requires of its bytes.
- **Export compares names in NFC.** Some file systems give back a name in a different Unicode form from the one written. A name on disk that equals the worked-out name once both are in NFC is that name, and Export neither renames nor removes it.
- **Import reads both forms and ignores the slug.** A name whose first part is a well-formed hash is `<hash>.<ext>`. Otherwise a name whose second part is a well-formed hash, after a non-empty first part, is `<slug>.<hash>.<ext>`. Import checks the hash against the bytes as before and never checks a slug against a Title, so editing a Title in a Resource file by hand needs no rename. Several files of one hash are accepted when each matches the hash and all have the same extension, whatever their slugs, and the next Export keeps the worked-out name and removes the rest. A git merge or a cut-off Export can leave two such files. Files of one hash with different extensions are still refused, because they give one asset two media types (ST-34), and the refusal names both.
- **Only the Rust host writes the new names.** ADR 0155 retires the TypeScript Export (`pnpm cube export`, `init`, `run`, `mcp` and the Vite-hosted development and test hosts), so the writer is built once, in `crates/host`. Both intakes read the new names (ADR 0156): the Rust intake, and the TypeScript reader that Mounting uses in the browser (`packages/aggregate`), which ADR 0155 does not retire. Readers ship before writers.

## Why

- **A person can find a Resource's file by name.** File browsers sort by name, so slug first groups a directory by Title. Hash first would sort it at random.
- **The name still proves the bytes.** The hash stays in the name and Import still checks it, so an asset overwritten under its name is still refused. ADR 0142's reason for rejecting readable names is met.
- **One naming rule.** ADR 0188 already turns a Title into a path segment, with shared test cases (`new_space_folder/folder_names.json`) for its Rust and TypeScript sides. A second rule would drift from it.
- **Building the writer once.** Writing the names in both runtimes would add code to a TypeScript Export that is being retired, and a shared test suite to keep the two alike until then.

## Rejected

- **A readable name with no hash (`meeting-notes.md`).** ADR 0142's reason still holds: an overwrite under one name changes nothing an Edit compares.
- **Editing an asset outside the app, or importing a folder of existing `.md` files by name.** Either makes a file owned by its name, which ADR 0142 rejected as the orphan body of ADR 0020. A slug only helps a person find a file. Editing one breaks its hash, and Import refuses it.
- **A stored `name` field in content, set once and kept.** Files would not move when a Title changes, but it needs a schema change, a way to edit it and a first value, and with no file intake for Markdown that first value would be the Title.
- **The lowest Resource id decides a shared asset's slug.** Every shared asset would get a slug, but some would be named after a Resource other than the one a person is looking for.
- **Keeping a file's existing name on Export.** Names would depend on a directory's history instead of its Aggregate, and hash-only files would never gain a slug.
- **Checking the slug against a Title on Import.** It proves nothing the hash does not, and it would refuse a hand edit of a Title until the file was renamed too.
- **Slugs on some kinds only.** It needs a list of kinds in the host, which ADR 0128 forbids.
- **A limit on ADR 0188's folder names too.** That changes what New Space shows and writes, and is a decision of its own.
- **Writing the new names in TypeScript.** It builds a second writer that is retired with its runtime.
- **Refusing every second file of one hash.** A git merge or a cut-off Export would leave a directory that cannot be imported until a person removes a file, though the two hold the same bytes under the same media type.
- **A format marker that makes an older reader refuse slugged names.** Shipping readers before writers covers it.

## Consequences

- Storage ST-31 and ST-34 name both forms and the slug rule, and ST-34 no longer says Export keeps the whole name of a file already there. ST-49 no longer refuses two files of one hash that share an extension. ST-131 and UI-111 take the NFC conversion. The next requirements refresh restates them.
- Storage ST-42, ST-49, ST-56 and ST-60 say what InfinityCube owns in `assets/` as the files named by a hash. Each now covers `<slug>.<hash>.<ext>` too, and the next refresh restates them. An author's file such as `notes.<hash>.md`, left alone until now, is owned: Import refuses it when the hash is not that of its bytes, or when it stands beside another file of that hash with a different extension. Export renames or removes it, so a copy such as `backup.<hash>.md` kept beside the original is removed by the next write.
- **Not built.** Neither intake reads slugged names, Export does not write them, and New Space does not yet convert a name to NFC.
- **Readers must ship before writers.** No marker in the format tells a reader which names to expect. A reader built before this decision ignores a file in `assets/` whose name does not begin with a hash, rather than refusing it. It would load a directory with slugged names and draw every asset as missing.
- A Title change now renames a file in the same write as the Resource file, in the desktop app and in `infinity-cube run`. A git diff shows a rename with no content change.
- Each Save of a text still writes a new hash, so in git each Save is still a delete and an add. A slug helps a person find a file, not follow its history.
- The `infinity-cube-authoring` skill, which describes `assets/`, names both forms.
