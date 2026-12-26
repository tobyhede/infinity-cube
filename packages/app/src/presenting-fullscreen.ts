import type { ResourceId } from '@project/core';

/** The browser's fullscreen, as presenting needs it. */
export interface Fullscreen {
  /** Ask for the whole document fullscreen, answering whether it was entered. Never rejects. */
  readonly enter: () => Promise<boolean>;
  readonly exit: () => void;
  readonly active: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
}

/** Navigation's presenting mode, and the two operations that change it. */
export interface PresentingTraversal {
  readonly presenting: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly present: () => void;
  readonly presentFrom: (resourceId: ResourceId) => void;
  readonly exitPresenting: () => void;
}

export interface PresentingFullscreen {
  /** Start presenting and, within the same activation, ask for fullscreen. */
  readonly present: () => void;
  /** {@link present}, from one Resource of the Active Graph. */
  readonly presentFrom: (resourceId: ResourceId) => void;
  /** Follow fullscreen and presenting until the returned function is called. */
  readonly connect: () => () => void;
}

/**
 * Presenting and the fullscreen it entered, ending together.
 *
 * Only {@link PresentingFullscreen.present} requests fullscreen, and it does so
 * synchronously inside the gesture, because the browser grants a request only
 * within a user activation. A presentation opened from a link has none, and
 * never asks, and neither does Present while the document is already
 * fullscreen, since that fullscreen is not the presentation's.
 *
 * `entered` is the invariant: it is true only while a fullscreen this module
 * requested is on and presenting is on. While it holds, fullscreen ending
 * ends presenting and presenting ending exits fullscreen. A presentation that
 * never entered fullscreen — refused, opened from a link, begun while already
 * fullscreen, or already left — is not touched by fullscreen another script
 * or the reader turns on and off.
 * A request granted after presenting has already ended is exited at once.
 * A requested fullscreen that is left before the browser reports it ends
 * presenting as one that was entered does.
 */
export function presentingFullscreen(
  fullscreen: Fullscreen,
  traversal: PresentingTraversal,
): PresentingFullscreen {
  let requested = false;
  let entered = false;
  let exitPending = false;
  const exitFullscreen = () => {
    if (!fullscreen.active()) return;
    exitPending = true;
    fullscreen.exit();
  };
  const onFullscreenChange = () => {
    if (exitPending) {
      exitPending = false;
      return;
    }
    if (fullscreen.active()) {
      if (!requested) return;
      requested = false;
      if (traversal.presenting()) entered = true;
      else exitFullscreen();
      return;
    }
    // A change that finds fullscreen off while a request stands is the
    // requested fullscreen, left before the browser reported it: WebKit
    // reports entering only once the document is no longer fullscreen.
    if (!entered && !requested) return;
    entered = false;
    requested = false;
    if (traversal.presenting()) traversal.exitPresenting();
  };
  const onTraversalChange = () => {
    if (traversal.presenting() || !entered) return;
    entered = false;
    exitFullscreen();
  };
  const enterFullscreen = (): void => {
    if (!traversal.presenting() || fullscreen.active()) return;
    requested = true;
    void fullscreen.enter().then((granted) => {
      if (!granted) requested = false;
    });
  };
  return {
    present: () => {
      traversal.present();
      enterFullscreen();
    },
    presentFrom: (resourceId) => {
      traversal.presentFrom(resourceId);
      enterFullscreen();
    },
    connect: () => {
      const stopFullscreen = fullscreen.subscribe(onFullscreenChange);
      const stopTraversal = traversal.subscribe(onTraversalChange);
      return () => {
        stopFullscreen();
        stopTraversal();
      };
    },
  };
}
