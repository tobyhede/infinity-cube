/**
 * The Command Dock's Spaces cluster: the Opener and the Open Spaces menu, the
 * Space you are in with its menu, and the report of an Exit that did not
 * happen. `CommandDock` mounts {@link SpacesControl}.
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  ChevronDownIcon,
  CloseIcon,
  CommandName,
  CopyIcon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ParentIcon,
  SpaceIcon,
  ToolbarButton,
  ToolbarGroup,
} from '@project/ui';
import type { UUID } from '@project/core';
import {
  exitReportSentence,
  openCount,
  openSpacesName,
  SPACES_LABEL,
  unwellElsewhere,
  unwellReport,
} from '../dock-model';
import type { MenuSide } from '../dock-placement';
import { SET_TRIGGER } from './command-dock-triggers';
import {
  DISCLOSURE_ALIGN,
  DISCLOSURE_SIDE_OFFSET,
  DISCLOSURE_WIDTH,
  useDockDisclosure,
  useIdentityCaret,
  type IdentityDisclosure,
} from './command-dock-shared';
import type { DockSpace } from './command-dock-chrome';
import { Divider, IdentitySurface, SetTrigger } from './CommandDockParts';

/**
 * **The one set of branded ids the Dock binds by hand.**
 *
 * `DropdownMenuRadioGroup` is generic over its value and `DropdownMenuRadioItem`
 * is generic over its own, and the type does not travel from the group to its
 * children: every JSX expression is `React.JSX.Element`, which is
 * `ReactElement<any, any>`, so even a `children` slot declared as
 * `ReactElement<DropdownMenuRadioItemProps<Value>>` accepts an item of any type
 * at all. TypeScript has no way to carry a parent's type argument into generic
 * JSX children, so a surface that writes both names it — once per set.
 *
 * **What is unbound is not a narrower check but no check.** An item left to
 * infer its own `Value` binds to nothing: `<DropdownMenuRadioItem value="none">`
 * inside a group of `MapId`s infers `'none'`, compiles, and comes back out of
 * `onValueChange` wearing the brand — so `onSelect(mapId: MapId)` is
 * handed a string that is not one, and its declared type is a lie the compiler
 * helped tell. Bound, that literal is a `TS2322` where it is written.
 * `ResourcesPopover`'s `FilterToggle` binds the same way, and
 * `tools/typing-fixtures/must-fail/mismatched-menu-item.tsx` is the standing
 * evidence that the rule bites.
 *
 * **The Map and Graph sets need no name here.** Both are `ChoiceMenu`, which
 * renders the group *and* its items from one type parameter — so the two halves
 * cannot be named differently because no call site writes the second one.
 *
 * **Two of the Dock's remaining radio groups are deliberately absent** and
 * neither wants adding: a Graph's colour is a plain `string` on both sides
 * (`onRecolor(graphId, color: string)`), so there is no narrower type to name;
 * and the dock-slot group re-parses through `dockSlot(next)` before it acts, so
 * the value it trusts is one the parser produced rather than one the JSX
 * claimed.
 */
const SpaceItem = DropdownMenuRadioItem<UUID>;

/**
 * The Space's chevron: an ordinary menu, the same one Map and Graph carry.
 *
 * **It does not disclose a list of Spaces.** A Space is a Space Resource, so the
 * Spaces in this Space are Resources in it, and the surface that offers
 * Resources already offers them.
 *
 * **The same grouping grammar as `MapMenuActions` and `GraphMenuActions`
 * minus the part that names a set:**
 * Rename beside Copy link to Space, then Exit Space — one separator between
 * the two groups. The list of Spaces this control does *not* draw is the
 * **open** set, and that belongs to the Open Spaces menu beside the Opener
 * control, where the question is which Space you are looking at rather than what
 * you can do to it.
 *
 * **Exit is what takes a Space out of the open set.** Moving between Spaces
 * closes nothing, so the open set only grows unless something takes from it. It sits in its own trailing group, separated by a
 * rule — the same position Delete holds on the Map and Graph menus — and
 * it is disabled on the meta Space, which cannot be exited.
 *
 * **It is `openSpaces.exit`'s rules and not this module's.** `CONTEXT.md`'s Exit
 * — wait on an in-flight commit, refuse for `failed` and `conflicted` naming the
 * recovery each has, warn and permit for `rejected` — is implemented there, and
 * `ExitReport` below draws the three arms of the `ExitSpaceResult` it answers.
 *
 * There is still no **Delete**, which a Map and a Graph both offer: deleting
 * the Space you are standing in has nowhere to leave you, and this surface does
 * not answer that. Exit is not it — exiting discards a session's place in a
 * Space, and the Space is untouched.
 */
function SpaceMenu({
  space,
  side = 'bottom',
  disclosure,
}: {
  readonly space: DockSpace;
  readonly side?: MenuSide;
  readonly disclosure: IdentityDisclosure;
}) {
  const { trigger, renameItem, triggerId, open, onOpenChange } = disclosure;
  const { restoresFocusOnClose } = useIdentityCaret();
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} triggerId={triggerId}>
      {trigger}
      <DropdownMenuContent
        align={DISCLOSURE_ALIGN}
        side={side}
        sideOffset={DISCLOSURE_SIDE_OFFSET}
        className={`nokey ${DISCLOSURE_WIDTH}`}
        finalFocus={restoresFocusOnClose}
      >
        <DropdownMenuGroup>
          {renameItem}
          <DropdownMenuItem className="gap-2" onClick={space.onCopyLink}>
            <CopyIcon />
            Copy link to Space
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {/* Its own trailing group, separated by a rule — the same position
              Delete holds on the Map and Graph menus. It is **not**
              destructive though, and does not draw as it — exiting a Space
              discards a session's place in it, not the Space, and
              re-entering costs one press on a Resource. Meta cannot be exited,
              so there the row is present and unavailable rather than gone —
              and that is the *only* case, which `exitDisabled` is named for.

              **Exit, because the glossary says Exit.** `CONTEXT.md` gives the
              word to the one action that closes an entered Space, and
              `openSpaces.exit` is spelled that way too; "Close Space" would
              collide with a Resource's Open and Close. */}
          <DropdownMenuItem
            className="gap-2"
            disabled={space.exitDisabled}
            onClick={() => space.onExit(space.currentSpaceId)}
          >
            <CloseIcon />
            Exit Space
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The two exits that did not happen, drawn where production's own refusals are:
 * in a portalled `AlertDialog` that owns the viewport.
 *
 * **The arms are `ExitSpaceResult`'s and there are three.** `exited` draws
 * nothing — the Space is gone from the Open Spaces menu and the canvas has moved, which
 * is the whole of the report. `warning` is a question, because ADR 0068 lets
 * Exit leave a `rejected` or `refused` Space that Retry cannot recover:
 * leaving loses the work, and refusing would trap the entry. ADR 0197 asks it
 * too before Exit discards the Space's unsaved source drafts. Answering the
 * warning hands its warnings back to the exit as an `ExitConfirmation`,
 * which is production's own second call rather than a second command. A
 * rejection Retry can still save, such as one for size, never reaches the
 * warning and is refused instead. `refused` is a
 * statement, and it names the recovery that already exists — Retry, or Resolve —
 * because ADR 0068 only makes a refusal worth making when it names an action.
 *
 * **It names the Space.** ADR 0082 binds the surface to say which open Space is
 * unwell, so a silent refusal is not an option — and it is the sentence that
 * says it, rather than the reader inferring it from where the dialog opened.
 *
 * No placement, for `PersistenceControl`'s reason: the dialog is portalled and
 * owns the viewport, so where the Dock is sitting is not part of the decision.
 */
function ExitReport({ space }: { readonly space: DockSpace }) {
  const report = space.exitReport;
  if (report === null) return null;

  const sentence = exitReportSentence(report.title, report.outcome);
  const dismiss = (open: boolean): void => {
    if (!open) space.onDismissExitReport();
  };

  if (report.outcome.kind === 'warning') {
    const { warnings } = report.outcome;
    return (
      <AlertDialog open onOpenChange={dismiss}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Exit {report.title} anyway?</AlertDialogTitle>
            <AlertDialogDescription>{sentence}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay in {report.title}</AlertDialogCancel>
            {/* The same command with the warnings handed back, which is exactly
                what `openSpaces.exit(spaceId, { warnings })` is for. */}
            <AlertDialogAction onClick={() => space.onExit(report.spaceId, { warnings })}>
              Exit {report.title}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return (
    <AlertDialog open onOpenChange={dismiss}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Can’t exit {report.title}</AlertDialogTitle>
          <AlertDialogDescription>{sentence}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>Stay in {report.title}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * `[Opener] [⌄]` — where you came from, and every other Space you have open.
 *
 * **The bar names one step, and the Open Spaces menu holds the rest.** Depth costs
 * width and the Dock is furniture at the edge of a canvas, so do not draw the
 * whole path: a few crossings deep it becomes a row of collapsed glyphs. One
 * named step — the Space you came from, the one a reader actually reaches for —
 * costs a word, and everything else moves behind the Open Spaces menu's `⌄`.
 *
 * **The Open Spaces menu is not the path.** It lists the *open* Spaces as the tree they
 * are, so a Space opened from Meta and left behind is in it beside the branch
 * you are standing on, indented under the Space it was entered from — a trail
 * could only offer what is above you. Selecting a row moves to it and closes
 * nothing, so the list a
 * reader learns stays the list they come back to — the shape of the menu does
 * not change under them when they use it.
 *
 * **The Open Spaces menu is always drawn, and Meta always tops it**, open or
 * not, so where navigation starts is reachable from every Space.
 *
 * At the root the shape is therefore `[∞ Spaces ⌄] [⬡ Space ⌄]`.
 */
function OpenerAndOpenSpaces({
  space,
  side = 'bottom',
  leaveMap,
}: {
  readonly space: DockSpace;
  readonly side?: MenuSide;
  /** Whether the Map may be left (`DockChrome.leaveMap`). */
  readonly leaveMap: boolean;
}) {
  const { id: triggerId, open, onOpenChange } = useDockDisclosure();
  const opener = space.opener;
  /**
   * **The open Spaces that are unwell, counted on the bar rather than inside
   * the menu.**
   *
   * The rows say *which* one and that is the whole of the detail — but ADR 0082
   * puts the announcement before the disclosure: "a standing failure announces
   * itself rather than waiting to be opened — a report you have to go and find
   * is not a report". A mark that exists only under the chevron is exactly that
   * report.
   *
   * The Space the reader is *in* is excluded, because it reports for itself:
   * its own persistence control and standing notice are on this same bar, with
   * the recovery in them. What this mark is for is the Space you are not
   * looking at.
   *
   * Derived in the model and read here, because the trigger's accessible name
   * (`openSpacesName`) reads the same number, and a count taken twice could
   * have the dot and the name disagree.
   */
  const unwell = unwellElsewhere(space.listing, space.currentSpaceId);
  /**
   * Meta's own row, whichever arm of `ListingRow` it is — `listing`
   * draws it first whether or not it is open (`open-spaces.ts`), so the first
   * row is always Meta's and nothing here has to ask which Space it names.
   * `null` only for the empty listing `SpaceApp`'s isolated mount draws.
   */
  const metaId = space.listing[0]?.spaceId ?? null;
  const selectRow = (spaceId: UUID): void => {
    const row = space.listing.find((candidate) => candidate.spaceId === spaceId);
    if (row !== undefined) space.onSelect(row.spaceId, row.title);
  };

  return (
    // Named for the surface it draws: the primitive's own default is a word
    // CONTEXT.md retires for it (`dock-commands.test.tsx` holds the name).
    <Breadcrumb aria-label="Open Spaces">
      {/* The Dock has one type scale and the trail is in it. `BreadcrumbList`
          defaults to `text-sm`, which is a page's scale, and the crumb takes
          its line height from the list; `compact` is the size the rest of the
          surface is at. */}
      <BreadcrumbList size="compact" className="command-dock__trail-list">
        {opener === null ? null : (
          <BreadcrumbItem className="command-dock__crumb">
            <BreadcrumbLink
              // A `ToolbarButton`, because the Dock is one `Toolbar`: a
              // plain `Button` in here is a control the roving tabindex does not
              // know about, so it takes a tab stop of its own and the bar stops
              // being one. `BreadcrumbLink` renders whatever it is given —
              // that is what the component is for — and the two buttons draw
              // identically, `ToolbarButton` being this same `Button`.
              render={
                <ToolbarButton
                  // **The Opener's ink is a shared variant and not a rule here.**
                  // The Opener recedes below the bar's own tone so the two rows
                  // read as a place and the volume it sits inside, and that is
                  // a Button's ink. Do not declare it over this class: that
                  // makes an application stylesheet a second owner of the
                  // shared recipe's appearance, winning only by load order.
                  variant="receded"
                  size="compact"
                  className="command-dock__crumb nokey"
                  aria-label={`Go to ${opener.title}`}
                  title={`Go to ${opener.title}`}
                  disabled={!leaveMap}
                  onClick={() => space.onSelect(opener.spaceId, opener.title)}
                />
              }
            >
              {/* A name and never an editor. A Space is renamed from inside it;
                  this one is somewhere you are not, so the one action it offers
                  is going there. */}
              <ParentIcon />
              <CommandName>{opener.title}</CommandName>
            </BreadcrumbLink>
          </BreadcrumbItem>
        )}
        {/* The grid places the list's items, so the track a row belongs in is a
            class on the `li` — and a placement class of its own, not the name
            control's borrowed. At the root the Open Spaces menu carries the word and
            stands in the name track; below it, it is a bare chevron in the
            disclosure track. */}
        <BreadcrumbItem
          className={opener === null ? 'command-dock__name-item' : 'command-dock__disclose'}
        >
          <DropdownMenu open={open} onOpenChange={onOpenChange} triggerId={triggerId}>
            <DropdownMenuTrigger
              id={triggerId}
              className={
                opener === null
                  ? `command-dock__spaces-trigger ${SET_TRIGGER.className}`
                  : 'nokey command-dock__more command-dock__disclose'
              }
              // The Dock's words, and {@link openSpacesName} is where they
              // and the reason for them live — the visible word and the
              // accessible name are one token, so the pair cannot drift.
              aria-label={openSpacesName(openCount(space.listing), unwell)}
              title="Switch Space"
              disabled={!leaveMap}
              // A `ToolbarButton` like every other control in the bar. It sits
              // in a breadcrumb rather than in a cluster, but the Dock's one
              // `Toolbar.Root` encloses it, so it takes no tab stop of its own.
              render={
                <ToolbarButton variant="ghost" size={opener === null ? SET_TRIGGER.size : 'icon'} />
              }
            >
              {/* **At the root the chevron says what it discloses**, and it
                    says it the way Resources does — the same `SetTrigger`, so the
                    two cannot space themselves differently. Below the root the
                    Opener's name stands beside the chevron and the pair reads
                    as a place and a way out of it; at the top there is no
                    Opener, and a bare chevron would open the region with a
                    mark that names nothing.

                    The OPEN mark: the Spaces set starts at Meta, while the
                    Space you are in carries the cube whichever Space it is. */}
              {opener === null ? (
                <SetTrigger icon={<ParentIcon />}>{SPACES_LABEL}</SetTrigger>
              ) : (
                <ChevronDownIcon />
              )}
              {/* The same dot the unwell row carries, on the control that
                    discloses it — one treatment for one meaning, so the mark on
                    the bar and the mark in the list read as one mark. It
                    is `aria-hidden` because the count above already says it,
                    and one state is announced once. */}
              {unwell === 0 ? null : (
                <span className="command-dock__unwell" data-unwell aria-hidden="true" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align={DISCLOSURE_ALIGN}
              side={side}
              sideOffset={DISCLOSURE_SIDE_OFFSET}
              className={`nokey ${DISCLOSURE_WIDTH}`}
            >
              {/* A radio group, as Map and Graph both use, because this is
                    the same question those ask: which of a set is the one you
                    are looking at. What differs is only that the set is nested,
                    and the indent is the whole of that difference. */}
              <DropdownMenuRadioGroup value={space.currentSpaceId} onValueChange={selectRow}>
                <DropdownMenuLabel>Open Spaces</DropdownMenuLabel>
                {/* Meta tops the list whether or not it is open (`listing`'s
                      own rule), so where navigation starts is one choice away
                      from every Space — including one reached by its own
                      address, which has no Opener. */}
                {space.listing.map((row) => {
                  if (!row.open) {
                    return (
                      <SpaceItem key={row.spaceId} value={row.spaceId} closeOnClick>
                        <ParentIcon />
                        {row.title}
                      </SpaceItem>
                    );
                  }
                  const report = unwellReport(row.persistence);
                  return (
                    <SpaceItem key={row.spaceId} value={row.spaceId} closeOnClick>
                      {/* The indent is **drawn**: a hairline per level, so
                          `Traversal` and `Platform` are visibly siblings and
                          the row you are on is three rules deep without anyone
                          counting pixels.
                          After the guides, each row carries its Space's mark —
                          OPEN for Meta, the cube for every other Space, as the
                          Space cluster draws it. */}
                      {row.depth === 0 ? null : (
                        <span className="command-dock__guides" aria-hidden="true">
                          {Array.from({ length: row.depth }, (_, level) => (
                            <span key={level} className="command-dock__guide" />
                          ))}
                        </span>
                      )}
                      {row.spaceId === metaId ? (
                        <ParentIcon />
                      ) : (
                        <span
                          className="inline-flex flex-none items-center text-muted-foreground"
                          aria-hidden="true"
                        >
                          <SpaceIcon />
                        </span>
                      )}
                      {row.title}
                      {/* **An unwell open Space is marked.** A list that says
                          nothing about `conflicted`, `failed` and `rejected`
                          makes a Space whose commit conflicted while the
                          reader was elsewhere look exactly like one that is
                          fine.

                          A dot and not a word: the row's job is to be picked,
                          and the sentence explaining a failure belongs to the
                          surface that offers the recovery — which is the Space's
                          own Dock, once you are in it. What the row owes is only
                          *which one*, and it says that to a screen reader too
                          rather than in colour alone. */}
                      {report === null ? null : (
                        <span className="command-dock__unwell" data-state={row.persistence.kind}>
                          {/* The `sr-only` span is the whole announcement. Do
                              not add a native `title` beside it: that says the
                              sentence a second time to a screen reader, and is
                              reachable by neither keyboard nor touch. If
                              this mark ever earns a pointer affordance it is
                              `Tooltip`'s, which `@project/ui` exports; a bare
                              `title` is a second, unstyled tooltip layer. */}
                          <span className="sr-only">{report}</span>
                        </span>
                      )}
                    </SpaceItem>
                  );
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

/**
 * `[↰ Opener] [⌄] │ [⬡ Rendering ⌄]` — where you came from, and where you are.
 *
 * Two shapes, decided by whether this Space was entered from another:
 *
 *   opened directly   `[∞ Spaces ⌄] │ [⬡ Space ⌄]`
 *   entered           `[↰ Opener] [⌄] │ [⬡ Space ⌄]`
 *
 * Two parts, and the split is the arrangement. The **Opener** is the Space
 * this one was Entered from, marked with a direction rather than the Space glyph because both are Spaces
 * and only their position differs, and the `⌄` beside it switches among every
 * open Space (`OpenerAndOpenSpaces` above).
 * The **cluster** is the Space you are in — a Map or Graph cluster in every
 * respect: a named disclosure, and Rename a command in that list.
 *
 * **The Spaces inside this one are not in either.** They are Space Resources, so
 * they are in the Resources list with every other Resource — as Resources, with nothing on
 * the row that goes into one. That is the difference the two surfaces keep: the Open Spaces menu
 * lists the Spaces already **open**, and the Resources list holds Resources. At the top
 * — the Meta Space — that list is every Space there is, which is the "All
 * Spaces" every comparable tool builds a separate screen for.
 *
 * **Only the Space you are in is authorable.** The Opener control draws a name and
 * never an editor: a Space is renamed from inside it, and two equally weighted
 * editable names would say you are in both.
 *
 * **Three elements it does not draw.** There is no Exit button on the bar —
 * Exit is in the Space menu — no separate list of open Spaces beside a trail
 * of ancestors, and no tooltip carrying depth — the Open Spaces menu's indent
 * carries it. The Open Spaces menu is the *set* of open Spaces; the Opener
 * control is the crossing.
 *
 * **What depth costs is width, and the two parts are how it is paid.** Only one
 * step is ever a word, so a fourth crossing costs nothing at all on the bar; and
 * in a vertical dock, where width is the scarce axis, the Opener takes a line
 * of its own above the cluster instead of running along beside it.
 */
export function SpacesControl({
  space,
  side = 'bottom',
  vertical = false,
  leaveMap,
}: {
  readonly space: DockSpace;
  readonly side?: MenuSide;
  readonly vertical?: boolean;
  /**
   * Whether the Map may be left (`DockChrome.leaveMap`). While it may
   * not, the opener's crumb, Open Spaces and the Space name are each a
   * `ToolbarButton` given `disabled`, so each is drawn unavailable as
   * {@link IdentitySurface}'s `menuDisabled` describes.
   */
  readonly leaveMap: boolean;
}) {
  return (
    /* Two parts rather than one group, because they have two jobs: the way
       back with the Open Spaces menu on it, and the commands on the Space you are in.
       The split is what lets the vertical dock put them on separate lines, and
       it costs no tab stop — the toolbar root is the Dock's, so both parts'
       controls are items in the one roving order. */
    <div className="command-dock__space">
      <OpenerAndOpenSpaces space={space} side={side} leaveMap={leaveMap} />
      {/* Always, because the region above always draws the Open Spaces menu. */}
      <Divider orientation={vertical ? 'horizontal' : 'vertical'} />
      <ToolbarGroup aria-label="Space" className="command-dock__cluster">
        <IdentitySurface
          icon={
            <span
              className="inline-flex flex-none items-center text-muted-foreground"
              aria-hidden="true"
            >
              <SpaceIcon />
            </span>
          }
          kind="Space"
          testId="space-title"
          title={space.title}
          triggerTitle="Space commands"
          onRename={space.onRename}
          menuDisabled={!leaveMap}
        >
          {(disclosure) => <SpaceMenu space={space} side={side} disclosure={disclosure} />}
        </IdentitySurface>
      </ToolbarGroup>
      {/* Outside the menu that spends it: the menu closes on the press, and a
          dialog mounted inside its content would go with it. */}
      <ExitReport space={space} />
    </div>
  );
}
