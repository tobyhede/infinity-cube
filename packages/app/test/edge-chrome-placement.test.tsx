import { describe, expect, it } from 'vitest';
import { RAISED_EDGE_CHROME_Z_INDEX } from '@project/react-flow-adapter';
import { edgeChromePlacement } from '../src/edge-chrome-placement';

describe('placing Edge chrome', () => {
  const titleBox = document.createElement('div');

  it.each([
    { revealed: false, onLine: false, titleZIndex: undefined, toolbarAnchor: titleBox },
    { revealed: false, onLine: true, titleZIndex: undefined, toolbarAnchor: undefined },
    {
      revealed: true,
      onLine: false,
      titleZIndex: RAISED_EDGE_CHROME_Z_INDEX,
      toolbarAnchor: titleBox,
    },
    {
      revealed: true,
      onLine: true,
      titleZIndex: RAISED_EDGE_CHROME_Z_INDEX,
      toolbarAnchor: undefined,
    },
  ])(
    'raises a revealed Title and anchors to one off the line: revealed $revealed, on the line $onLine',
    ({ revealed, onLine, titleZIndex, toolbarAnchor }) => {
      const placement = edgeChromePlacement(revealed, onLine, titleBox);

      expect(placement.titleZIndex).toBe(titleZIndex);
      expect(placement.toolbarAnchor).toBe(toolbarAnchor);
    },
  );

  it('reports a Title that is not mounted as an anchor still to come', () => {
    expect(edgeChromePlacement(true, false, null).toolbarAnchor).toBeNull();
  });
});
