import { EMPTY_ASSET } from '../src/domain';
import { describe, expect, it } from 'vitest';
import {
  READING,
  sourceTextShouldRead,
  sourceTextState,
  type SourceTextRead,
} from '../src/view/source-text-state';

describe('source text state', () => {
  const url = EMPTY_ASSET;
  const refused: SourceTextRead = { url, text: { state: 'refused', refused: 'not available' } };

  it('keeps a wanted refusal but clears it when the text is no longer wanted', () => {
    expect(sourceTextState(refused, url, true, undefined).read).toBe(refused);
    expect(sourceTextState(refused, url, false, undefined)).toEqual({
      read: { url, text: READING },
      visible: READING,
    });
  });

  it('prefers cached text including an empty string to the previous result', () => {
    expect(sourceTextState(refused, url, true, '').visible).toEqual({ state: 'read', text: '' });
  });

  it('requests only wanted text that the cache cannot answer', () => {
    expect(sourceTextShouldRead(true, undefined)).toBe(true);
    expect(sourceTextShouldRead(false, undefined)).toBe(false);
    expect(sourceTextShouldRead(true, '')).toBe(false);
  });
});
