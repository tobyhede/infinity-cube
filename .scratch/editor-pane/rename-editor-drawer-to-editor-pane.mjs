#!/usr/bin/env node
/**
 * ADR 0198: the Editor Drawer becomes the Editor Pane.
 *
 * Tracked so that a branch in flight can replay the rename rather than
 * hand-merge it. The mask / rewrite / unmask design is the one in
 * `.scratch/thing-and-diagram/rename-layout-to-diagram.mjs`; read that header
 * first. What follows is only what is different about this word.
 *
 * Usage, from the repository root:
 *   node .scratch/editor-pane/rename-editor-drawer-to-editor-pane.mjs [--dry]
 *   pnpm exec prettier --write <the files it names>
 *
 * The second line is not optional: the new names have other lengths, so lines
 * re-wrap.
 *
 * **"Drawer" is also a word in its own right.** A panel that slides from the
 * edge of the screen is a drawer, the shadcn component is `Drawer`, and
 * `Drawer<D>` in `source-edited.tsx` is the thing that draws a Resource's
 * content. None of them is the Editor Drawer, so each is masked below.
 *
 * **The new name is written in full.** `CONTEXT.md` avoids "pane" alone, and
 * the canvas has a pane of its own. A compound (`useDrawerTabClose`) and a
 * phrase ("the drawer") both gain "Editor". A local variable named `drawer`
 * becomes `pane`, because its declaration says which one it is.
 *
 * One edit is NOT produced here, and a branch replaying this takes it from the
 * merge: this rename's guard block in
 * `test/unit/current-domain-vocabulary.test.ts`.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const repoRoot = process.cwd();
const dryRun = process.argv.includes('--dry');

/** Records of what was decided or done under the old name. */
const HISTORICAL = ['docs/adr/', 'docs/superpowers/', '.scratch/'];

/** Files not to open: lockfiles, vendored text, and the glossary, whose _Avoid_ entries spell the word. */
const EXCLUDED_PATHS = ['pnpm-lock.yaml', 'skills-lock.json', '.agents/', 'CONTEXT.md'];

/** The generic word, and shadcn's component, in every file. */
const PROTECTED = [
  // A drawer from the edge of the screen.
  /\bDrawer from the screen edge\b/g,
  /\bscreen-edge drawer\b/g,
  /\ban edge drawer\b/g,
  // The registry's component, in UI-33 and in G22 of its trace.
  /\bSheet, Drawer\b/g,
  // Citations of text this does not rewrite: an ADR's file name, a working
  // note, and a file as it stood at a commit.
  /\b\d{4}-[a-z0-9-]+/g,
  /\.scratch\/[A-Za-z0-9._/-]+/g,
  /\/blob\/[0-9a-f]{40}\/[A-Za-z0-9._/-]+/g,
];

/** The thing that draws, in the one file that has it. */
const FILE_PROTECTED = {
  'packages/resource-api/src/view/source-edited.tsx': [/\bDrawer<D>/g, /\bdrawer\b/g],
};

/** Applied in order, after masking. */
const RENAMES = [
  // The component and its module, named as `SourceEditorPaneStore` is.
  [/\bSourceEditDrawer/g, 'SourceEditorPane'],
  [/\bsource-edit-drawer\b/g, 'source-editor-pane'],

  // The name in full, in every case it is written in, and across a wrapped comment.
  [/\b([Ee]ditor)(\s+(?:(?:\*|\/\/)\s+)?)Drawer/g, '$1$2Pane'],
  [/EDITOR_DRAWER/g, 'EDITOR_PANE'],
  [/ditorDrawer/g, 'ditorPane'],
  [/editor-drawer/g, 'editor-pane'],

  // Compounds that left "editor" out.
  [/\buse-drawer-/g, 'use-editor-pane-'],
  [/\bdrawer(?=[A-Z])/g, 'editorPane'],
  [/Drawer(?=[A-Z])|(?<=[a-z])Drawer/g, 'EditorPane'],

  // Phrases.
  [/\ba drawer\b/g, 'an Editor Pane'],
  [/\b([Tt]he|narrow|draft and) drawer\b/g, '$1 Editor Pane'],
  [/^(\s*(?:\*|\/\/)\s+)drawer\b/gm, '$1Editor Pane'],
  [/\bdrawer(?=['’]s\b| source edit\b)/g, 'Editor Pane'],
  [/^(\s*\*\s+)Drawer\b/gm, '$1Pane'],

  // What is left is a local variable.
  [/\bdrawer\b/g, 'pane'],
];

/** A sentinel no source in this repository contains. */
const mask = (index) => `@@PROTECTED_${index}@@`;

const rewrite = (text, file) => {
  const captured = [];
  let masked = text;
  for (const pattern of [...PROTECTED, ...(FILE_PROTECTED[file] ?? [])]) {
    masked = masked.replace(pattern, (match) => {
      captured.push(match);
      return mask(captured.length - 1);
    });
  }
  for (const [from, to] of RENAMES) masked = masked.replace(from, to);
  return masked.replace(/@@PROTECTED_(\d+)@@/g, (_, index) => captured[Number(index)]);
};

/** Regular blobs only: `CLAUDE.md` and the skill directories are symlinks. */
const REGULAR_FILE_MODES = new Set(['100644', '100755']);

const tracked = execFileSync('git', ['ls-files', '--stage', '-z'], {
  cwd: repoRoot,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\0')
  .flatMap((entry) => {
    const separator = entry.indexOf('\t');
    if (separator === -1) return [];
    const file = entry.slice(separator + 1);
    if (!REGULAR_FILE_MODES.has(entry.slice(0, 6))) return [];
    return [...HISTORICAL, ...EXCLUDED_PATHS].some((path) => file.startsWith(path)) ? [] : [file];
  });

const BINARY = /\.(png|jpg|jpeg|gif|ico|icns|woff2?|pdf)$/i;

const changed = [];
for (const file of tracked) {
  const absolute = join(repoRoot, file);
  if (BINARY.test(file) || !existsSync(absolute)) continue;
  const before = readFileSync(absolute, 'utf8');
  if (!/drawer/i.test(before)) continue;
  const after = rewrite(before, file);
  if (after === before) continue;
  changed.push(file);
  if (!dryRun) writeFileSync(absolute, after);
}

/** No tracked path outside the trees above spells the generic word. */
const renamed = tracked.flatMap((file) => {
  const to = rewrite(file, '');
  return to === file ? [] : [[file, to]];
});
for (const [from, to] of renamed) {
  if (!dryRun) execFileSync('git', ['mv', from, to], { cwd: repoRoot });
}

const destination = new Map(renamed);
for (const file of new Set([...changed, ...destination.keys()])) {
  console.log(destination.get(file) ?? file);
}
console.error(
  `${dryRun ? 'would rewrite' : 'rewrote'} ${changed.length} files, ${dryRun ? 'would rename' : 'renamed'} ${renamed.length} paths`,
);
