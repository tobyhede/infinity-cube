import { Suspense, useCallback, useEffect, useRef } from 'react';
import type { RenderedMarkdownProps, SourceEditorProps } from '@project/resource-api/view';
import { Button } from './Button';
import { RenderedMarkdown } from './RenderedMarkdown';
import { MarkdownSourceEditor } from './markdown-source-editor-lazy';
import type { MarkdownSourceEditorHandle } from './MarkdownSourceEditor';
import { cn } from './lib/utils';
import { answerSourceEditorKey } from './source-editor-keys';
import './markdown-resource-body.css';

/**
 * The text components every Resource surface provides a plugin through the
 * Resource API (ADR 0142): Markdown rendered by the one parser and sanitiser
 * (`RenderedMarkdown`), and the source editor (`MarkdownSourceEditor`), so a
 * plugin reaches neither CodeMirror nor a parser of its own, and the same text
 * reads the same on the Map and on the Stage.
 */

/**
 * Markdown as a Resource surface renders it, with the press that begins an
 * edit where the plugin offers one: a ghost `Button` over the whole text, out
 * of the tab order since the rail's Edit is the keyboard's way in. It lies
 * outside the plugin's own region, so the wheel over it stays the canvas's.
 */
export function HostRenderedMarkdown({
  markdown,
  drawnName,
  className,
  edit,
}: RenderedMarkdownProps) {
  // `markdown-resource-body` carries the values the rendered text's own rules
  // read: its gutter, its inset and its headings' weight.
  return (
    <div className="markdown-resource-body">
      <RenderedMarkdown
        markdown={markdown}
        drawnName={drawnName}
        className={cn('markdown-resource-body__rendered resource__body', className)}
      />
      {edit !== undefined && (
        <Button
          variant="ghost"
          className="markdown-resource-body__edit-target"
          aria-label={edit.label}
          tabIndex={-1}
          onClick={(event) => {
            event.stopPropagation();
            edit.begin();
          }}
        />
      )}
    </div>
  );
}

/**
 * The source editor as the Editor Pane draws it (ADR 0192), the one place a
 * source edit is drawn. It handles the two keys the editor withholds from
 * CodeMirror (ADR 0063, `PANE_OWNED_KEYS`): `Mod-Enter` runs `onSave`, and
 * `Escape` discards nothing (ADR 0193). Neither goes further, so no element
 * around the editor acts on it (the case in
 * `packages/ui/test/ResourceTextHost.test.tsx`). The Editor Pane draws Save, the
 * edit's Cancel and a refused Save itself. A focus that leaves ends nothing
 * (ADR 0064). `nodrag` stops a text selection dragging the Resource and `nopan`
 * stops a click-drag panning the canvas.
 */
export function EditorPaneSourceEditor({
  value,
  onValueChange,
  ariaLabel,
  autoFocus = false,
  onSave,
  className,
}: SourceEditorProps) {
  const handle = useRef<MarkdownSourceEditorHandle | null>(null);
  /**
   * Whether the caret is still to be placed. The editor may arrive behind
   * `lazy`, so the request outlives the render that made it: the effect takes
   * it when the handle is already there, and `receive` when it arrives.
   */
  const wantsCaret = useRef(false);
  const receive = useCallback((next: MarkdownSourceEditorHandle | null) => {
    handle.current = next;
    if (next !== null && wantsCaret.current) {
      wantsCaret.current = false;
      next.focus();
    }
  }, []);
  useEffect(() => {
    if (!autoFocus) return;
    if (handle.current === null) wantsCaret.current = true;
    else handle.current.focus();
  }, [autoFocus]);
  return (
    <div
      className={cn(
        'markdown-resource-body markdown-resource-body--editing nodrag nopan',
        className,
      )}
      onKeyDown={(event) => answerSourceEditorKey(event, onSave)}
    >
      <Suspense fallback={<div className="markdown-resource-body__pending" aria-hidden="true" />}>
        <MarkdownSourceEditor
          ref={receive}
          className="markdown-resource-body__source"
          value={value}
          ariaLabel={ariaLabel}
          onValueChange={onValueChange}
        />
      </Suspense>
    </div>
  );
}
