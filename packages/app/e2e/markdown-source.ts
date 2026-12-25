import type { Locator } from '@playwright/test';

export const PRIMARY_MODIFIER = process.platform === 'darwin' ? 'Meta' : 'Control';

/**
 * Read the source CodeMirror is showing, preserving line breaks and leading spaces.
 *
 * It joins the rendered lines, since they are separate elements and the
 * editor's own `textContent` runs them together. It takes no selection to do
 * it: a selection's text differs by engine, WebKit ending it with a line break
 * the source does not have, and taking one on a focused editor mid-test would
 * have to be undone.
 *
 * It reads what is *rendered*, and CodeMirror renders only the lines in view. A
 * document taller than the pane would answer truncated, so this refuses rather than
 * quietly returning a prefix that reads like a persistence bug at the call site.
 */
export const markdownSource = (editor: Locator): Promise<string> =>
  editor.evaluate((element) => {
    const scroller = element.closest('.cm-scroller');
    if (scroller !== null && scroller.scrollHeight > scroller.clientHeight + 1) {
      throw new Error(
        'markdownSource() reads only the lines CodeMirror has rendered, and this document ' +
          'is taller than its viewport. Assert on a shorter source, or read the document ' +
          'through the editor state instead.',
      );
    }

    return Array.from(element.querySelectorAll('.cm-line'), (line) => line.textContent).join('\n');
  });
