import type { AssetRef } from '../domain';

export type TextAnswer =
  | { readonly state: 'read'; readonly text: string }
  | { readonly state: 'refused'; readonly refused: string };

export type SourceText = TextAnswer | { readonly state: 'reading' };

export const READING: SourceText = { state: 'reading' };

export interface SourceTextRead {
  readonly url: AssetRef;
  readonly text: SourceText;
}

interface SourceTextState {
  readonly read: SourceTextRead;
  readonly visible: SourceText;
}

export function sourceTextState(
  last: SourceTextRead,
  url: AssetRef,
  wanted: boolean,
  cached: string | undefined,
): SourceTextState {
  const read = !wanted && last.text.state === 'refused' ? { url, text: READING } : last;
  const visible: SourceText =
    cached === undefined
      ? read.url === url
        ? read.text
        : READING
      : { state: 'read', text: cached };
  return { read, visible };
}

export function sourceTextShouldRead(wanted: boolean, cached: string | undefined): boolean {
  return wanted && cached === undefined;
}
