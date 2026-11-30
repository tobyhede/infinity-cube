import { branchOffset } from '../presenting-branch-offset';
import { useEffect, useRef } from 'react';
import { Button, Kbd, KbdGroup } from '@project/ui';
import { bindingOf } from '../key-bindings';
import type { Move } from '../navigation';

export interface PresentingChromeProps {
  /** The moves available from the active resource, with the selected one marked. */
  moves: readonly Move[];
  /** Whether Traversal history contains a previous Resource — false on the starting Resource. */
  canRetreat: boolean;
  /**
   * Move the selection by a signed number of places, which is Navigation's own
   * `selectBranch`.
   *
   * The chrome takes the delta rather than an index because it is the one that
   * knows where the selection currently sits in the list it drew: it renders
   * `moves` in order and marks one of them, so the arithmetic is a read of its
   * own output. Do not compute it in `App`: the composition would then
   * re-derive the list's shape to answer a question about a control it does
   * not draw.
   */
  onSelectBranch: (delta: number) => void;
  onAdvance: () => void;
  /** Traverse back, the same Navigation operation Arrow Left performs. */
  onRetreat: () => void;
  onExit: () => void;
  /** Copy the exact Map, Graph and Resource currently being presented. */
  onCopyLink: () => void;
  /** Open a Notes window following this presentation, the S key's command (ADR 0129). */
  onOpenNotes: () => void;
  /** Whether the notes are shown under the Stage, for rehearsing on one screen. */
  notesShown: boolean;
  /** Show or hide the notes under the Stage, the N key's command. */
  onToggleNotes: () => void;
}

/**
 * How a move names itself: the action it performs, then the Resource it goes to.
 *
 * One wording, used by the control's accessible name and by the line that
 * announces the selection, so the two cannot drift into saying different resources
 * about the same move.
 */
function moveLabel(move: Move): string {
  return `${move.selected ? 'Go to' : 'Choose'} ${move.title}`;
}

/** One line of the keyboard guidance: the keys, and what pressing them does. */
interface KeyboardCommand {
  /** The keys that run it, as the guidance draws them. */
  readonly keys: readonly string[];
  /** What running it does, in the guidance's own words. */
  readonly action: string;
}

/**
 * The commands available right now, in the order the guidance lists them.
 *
 * Only what the presenter can actually do: Up/Down needs something to choose
 * between, Right needs somewhere to go, Left and Home need somewhere to go back to.
 * Escape is unconditional — leaving presentation is always available.
 */
function availableCommands(
  moves: readonly Move[],
  canRetreat: boolean,
): readonly KeyboardCommand[] {
  const commands: KeyboardCommand[] = [];
  if (moves.length > 1) commands.push({ keys: ['↑', '↓'], action: 'choose' });
  if (moves.length > 0) commands.push({ keys: ['→', 'PgDn'], action: 'go' });
  if (canRetreat) {
    commands.push({ keys: ['←', 'PgUp'], action: 'back' });
    commands.push({ keys: ['Home'], action: 'start' });
  }
  commands.push({ keys: ['S'], action: 'notes' });
  commands.push({ keys: ['N'], action: 'rehearse' });
  commands.push({ keys: ['Esc'], action: 'overview' });
  return commands;
}

/**
 * The presenter's controls, drawn in the Stage's strip below the frame.
 *
 * The Stage shows one Resource and no Map, so a fork's branches are not on
 * screen; what the presenter needs is to understand their options, and
 * enumerating them here does that.
 *
 * A line renders as a one-item list: the degenerate fork, not a second mode
 * (ADR 0024). A sink renders as none, marking the end of this traversal. Zero,
 * one and many outgoing Edges are one mechanism — nothing here asks whether the
 * Graph is linear.
 *
 * **A move names the action it performs.** Choosing is not going: an unselected
 * move is `Choose <Title>` and selects without moving on, while the
 * selected one is `Go to <Title>` and commits. They are deliberately not radios,
 * toggles or disabled destinations — selection alone is not the completed
 * action, and every control here is a button that does what its name says.
 *
 * Controlled throughout. Navigation owns the moves, the selected branch,
 * Traversal history and every operation; this draws them and calls back.
 */
export function PresentingChrome({
  moves,
  canRetreat,
  onSelectBranch,
  onAdvance,
  onRetreat,
  onExit,
  onCopyLink,
  onOpenNotes,
  notesShown,
  onToggleNotes,
}: PresentingChromeProps) {
  const selectedIndex = moves.findIndex((move) => move.selected);
  const selected = moves[selectedIndex];
  const selectedResourceId = selected?.resourceId;
  const selectedMove = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const overview = useRef<HTMLButtonElement>(null);
  /**
   * Focus owed by this chrome, and by nothing else.
   *
   * Advancing and retreating destroy the control that ran them — the move list
   * is rebuilt from the Resource arrived at — so a pointer or keyboard user who
   * activated one here would be left on `<body>`. The debt is set in the
   * handler and paid in the effect below, once the replacement controls are in
   * the tree.
   *
   * It **begins owed**, because entering presentation strands focus in the same
   * way: the Dock's commands, Present among them, are hidden while presenting
   * (`command-dock.css`), and Space, which advances, defers to whatever has
   * focus. Claiming focus here is what makes the first Space advance.
   *
   * It is deliberately **not** set for a traversal performed with the global
   * arrow keys: focus is wherever the presenter left it, and moving it into the
   * chrome merely because Navigation changed is exactly what the shared live
   * region exists to avoid.
   */
  const focusOwed = useRef(true);

  const traversed = (command: () => void) => (): void => {
    focusOwed.current = true;
    command();
  };

  useEffect(() => {
    if (!focusOwed.current) return;
    focusOwed.current = false;
    // The newly selected move, or — at a sink — Back where there is one and
    // Overview otherwise. Each is the control that took the place of the one
    // just activated.
    (selectedMove.current ?? back.current ?? overview.current)?.focus();
  }, [moves, canRetreat]);

  // A bounded row scrolls rather than wraps, so the selected choice can be off
  // screen after an Up or Down that never touched the chrome.
  //
  // Keyed on which move is selected, and deliberately **not** on `moves`: `App`
  // calls `navigation.moves()` during render, so that array is a fresh identity
  // every time and the effect would run on every render of the application. A
  // presenter who has scrolled a wide fork's row sideways to read a distant
  // choice would have it snapped back by any unrelated publish. The Resource's id
  // rather than the index, so advancing to a new choice set scrolls too.
  useEffect(() => {
    selectedMove.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedResourceId]);

  return (
    <div
      data-testid="presenting-chrome"
      // Its own container, so the responsive rule below reads the width the
      // chrome actually has rather than the viewport's.
      // React Flow's live Space-key pan activation subscription reaches this
      // chrome outside the canvas, so `.nokey` excludes all of its controls.
      className="nokey @container border-t border-border bg-background"
    >
      <div className="flex items-center gap-4 p-3 @max-3xl:flex-col @max-3xl:items-stretch">
        {/*
          One polite region over both, because they form one announcement: what the
          presenter can do from the Resource they are on. A changed choice set is
          announced where it changed, without focus being moved to say it.
        */}
        <div
          role="status"
          aria-live="polite"
          // `role="status"` is atomic by default, which re-reads every choice
          // whenever any of them changes — four labels for one Arrow Down that
          // moved the selection by one. Announcing what changed is the whole
          // point of the region, so it says so.
          aria-atomic="false"
          data-testid="presenting-choices"
          className="min-w-0 flex-1"
        >
          {moves.length === 0 ? (
            <p data-testid="presenting-end" className="text-sm text-muted-foreground">
              End of Graph
            </p>
          ) : (
            <>
              {/*
                The selection, as text, because nothing else in this region is.
                Up and Down rewrite an `aria-label` and a variant class, and
                neither is a text change — so with `aria-atomic="false"` the
                region would have nothing to read and a screen-reader presenter
                would arrow across a fork in silence. Focus deliberately does not move for
                those keys, so this is the only surface left that can say what
                changed. It carries the same wording as the control it names.
              */}
              {selected !== undefined && (
                <span className="sr-only" data-testid="presenting-selection">
                  {moveLabel(selected)}
                </span>
              )}
              <ul
                data-testid="presenting-moves"
                // `overflow-x-auto` clips vertically as well as horizontally, and
                // this row is where the chrome puts focus — so the padding has to
                // clear `Button`'s 2px focus outline at its 2px offset, or the
                // indicator this component goes out of its way to place lands
                // half-cut.
                className="flex [scrollbar-width:thin] gap-2 overflow-x-auto py-1.5"
              >
                {moves.map((move, index) => (
                  <li key={move.resourceId} className="shrink-0">
                    <Button
                      ref={move.selected ? selectedMove : null}
                      variant={move.selected ? 'default' : 'secondary'}
                      // The action, not the destination. The visible text is the
                      // Resource's title and the name is that title with the verb in
                      // front of it, so voice control can still say what is
                      // written on the control.
                      aria-label={moveLabel(move)}
                      // The control that performs the shortcut announces it. Only
                      // the selected move has one: Up and Down move the selection
                      // rather than acting on any single choice, and Space is a
                      // button's own activation rather than a shortcut of ours.
                      aria-keyshortcuts={
                        move.selected ? bindingOf('presenting.advance').ariaKeyShortcuts : undefined
                      }
                      className="max-w-[16rem] @max-3xl:min-h-11"
                      onClick={
                        move.selected
                          ? traversed(onAdvance)
                          : () => onSelectBranch(branchOffset(index, selectedIndex))
                      }
                    >
                      {/* Truncation belongs on this span rather than on the
                        Button. `Button` is `inline-flex`, so a bare string is
                        an anonymous flex item that `text-overflow` never
                        reaches — a long title then overflows past *both* ends
                        of a centred button and is hard-clipped at each, losing
                        the beginning of the Resource's name with no ellipsis to
                        say so. */}
                      <span className="min-w-0 truncate">{move.title}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 @max-3xl:flex-wrap @max-3xl:justify-between">
          <Button
            variant="secondary"
            aria-keyshortcuts={bindingOf('presenting.openNotes').ariaKeyShortcuts}
            onClick={onOpenNotes}
          >
            Notes window
          </Button>

          <Button
            variant={notesShown ? 'default' : 'secondary'}
            aria-pressed={notesShown}
            aria-keyshortcuts={bindingOf('presenting.toggleNotes').ariaKeyShortcuts}
            onClick={onToggleNotes}
          >
            Rehearsal notes
          </Button>

          <Button variant="secondary" onClick={onCopyLink}>
            Copy link to this presentation point
          </Button>

          {canRetreat && (
            <Button
              ref={back}
              variant="secondary"
              aria-keyshortcuts={bindingOf('presenting.retreat').ariaKeyShortcuts}
              className="@max-3xl:min-h-11"
              onClick={traversed(onRetreat)}
            >
              Back
            </Button>
          )}

          <ul
            data-testid="presenting-keys"
            // Below the breakpoint the guidance drops to its own line under Back
            // and Overview rather than being withdrawn: the commands it lists
            // are still bound, and a presenter on a narrow screen may well have
            // a keyboard.
            className="flex items-center gap-3 text-xs text-muted-foreground @max-3xl:order-last @max-3xl:w-full @max-3xl:flex-wrap"
          >
            {availableCommands(moves, canRetreat).map((command) => (
              <li key={command.action} className="flex items-center gap-1.5 whitespace-nowrap">
                <KbdGroup>
                  {command.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </KbdGroup>
                {command.action}
              </li>
            ))}
          </ul>

          <Button
            ref={overview}
            variant="secondary"
            aria-keyshortcuts={bindingOf('presenting.exitPresenting').ariaKeyShortcuts}
            data-testid="exit-presenting"
            className="@max-3xl:min-h-11"
            onClick={onExit}
          >
            Overview
          </Button>
        </div>
      </div>
    </div>
  );
}
