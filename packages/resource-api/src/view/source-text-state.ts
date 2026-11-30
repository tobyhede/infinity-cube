import type { AssetRef } from '../domain';

export type TextAnswer =
  | { readonly state: 'read'; readonly text: string }
  | { readonly state: 'refused'; readonly refused: string };

export type Text = TextAnswer | { readonly state: 'reading' };

export const READING: Text = { state: 'reading' };

export interface SourceTextRead {
  readonly url: AssetRef;
  readonly text: Text;
}

interface SourceTextState {
  readonly read: SourceTextRead;
  readonly visible: Text;
}

export function sourceTextState(
  last: SourceTextRead,
  url: AssetRef,
  wanted: boolean,
  cached: string | undefined,
): SourceTextState {
  const read = !wanted && last.text.state === 'refused' ? { url, text: READING } : last;
  const visible: Text =
    cached === undefined
      ? read.url === url
        ? read.text
        : READING
      : { state: 'read', text: cached };
  return { read, visible };
}
