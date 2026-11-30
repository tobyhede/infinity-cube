import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const COUNTED_OPERATORS = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.AsteriskAsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
  ts.SyntaxKind.PercentEqualsToken,
]);

/**
 * The decisions each file still makes inside React, from before ADR 0184.
 * These only ever go down: move a decision into a pure function and lower the
 * file's number in the same commit, and delete the entry at zero. Never raise
 * one, and never add a file.
 */
type DecisionKind = 'calculation' | 'branch' | 'render write';
type Ceiling = Partial<Record<DecisionKind, number>>;
const CEILING = new Map<string, Ceiling>(
  Object.entries({
    'packages/app/src/App.tsx': { branch: 6 },
    'packages/app/src/addressed-resource.ts': { branch: 1 },
    'packages/app/src/camera-moving.ts': { branch: 1 },
    'packages/app/src/canvas-rendering.ts': { branch: 3 },
    'packages/app/src/canvas-resource-authoring.ts': { branch: 11, 'render write': 4 },
    'packages/app/src/components/Application.tsx': { branch: 2 },
    'packages/app/src/components/AuthorableEdge.tsx': { branch: 15 },
    'packages/app/src/components/CanvasCentre.tsx': { branch: 1, calculation: 10 },
    'packages/app/src/components/CanvasContinuation.tsx': { branch: 13 },
    'packages/app/src/components/CanvasMapEmbed.tsx': { branch: 3, calculation: 6 },
    'packages/app/src/components/ChromeContinuation.tsx': { branch: 11 },
    'packages/app/src/components/CommandDock.tsx': {
      branch: 22,
      'render write': 3,
      calculation: 10,
    },
    'packages/app/src/components/CommandDockMapGraph.tsx': { branch: 4 },
    'packages/app/src/components/CommandDockParts.tsx': { branch: 5 },
    'packages/app/src/components/CommandDockResources.tsx': { branch: 6 },
    'packages/app/src/components/CommandDockSpaces.tsx': { branch: 9 },
    'packages/app/src/components/DeleteConfirmation.tsx': { branch: 4 },
    'packages/app/src/components/EmbeddedMapAuthoring.tsx': {
      branch: 15,
      'render write': 2,
      calculation: 14,
    },
    'packages/app/src/components/FullView.tsx': { branch: 1 },
    'packages/app/src/components/GitHubLocationForm.tsx': { branch: 2 },
    'packages/app/src/components/NewResourcePreview.tsx': { branch: 4, calculation: 8 },
    'packages/app/src/components/NotesWindow.tsx': { branch: 4, calculation: 1 },
    'packages/app/src/components/NotesWindowApplication.tsx': { branch: 4, calculation: 5 },
    'packages/app/src/components/OpenSpacesApplication.tsx': { branch: 1 },
    'packages/app/src/components/PersistenceControl.tsx': { branch: 12, 'render write': 2 },
    'packages/app/src/components/PresentedMapEmbed.tsx': { branch: 1 },
    'packages/app/src/components/PresentedNotesList.tsx': { branch: 2 },
    'packages/app/src/components/PresentedSpaceMap.tsx': { branch: 10 },
    'packages/app/src/components/PresentingChrome.tsx': { branch: 6, calculation: 1 },
    'packages/app/src/components/PresentingStage.tsx': { branch: 2 },
    'packages/app/src/components/ResourceConnect.tsx': { branch: 6 },
    'packages/app/src/components/ResourcesPopover.tsx': {
      branch: 49,
      calculation: 8,
      'render write': 4,
    },
    'packages/app/src/components/ShellNotice.tsx': { branch: 3 },
    'packages/app/src/components/ShortcutSheet.tsx': { branch: 2 },
    'packages/app/src/components/SpaceCanvas.tsx': {
      branch: 136,
      'render write': 5,
      calculation: 22,
    },
    'packages/app/src/components/StagedResource.tsx': { branch: 1 },
    'packages/app/src/components/StartPage.tsx': { branch: 21 },
    'packages/app/src/components/StartWindow.tsx': { branch: 24 },
    'packages/app/src/components/cameras.tsx': { branch: 1 },
    'packages/app/src/components/command-dock-shared.ts': { branch: 1 },
    'packages/app/src/dock-chrome.ts': { branch: 9 },
    'packages/app/src/edge-authoring-react.tsx': { branch: 28 },
    'packages/app/src/embedded-editor-camera.ts': { calculation: 24, branch: 3, 'render write': 1 },
    'packages/app/src/keep-editor-in-view.ts': { branch: 2, calculation: 2 },
    'packages/app/src/key-dispatcher.ts': { branch: 1 },
    'packages/app/src/leave-guard.ts': { branch: 1 },
    'packages/app/src/open-spaces-context.ts': { branch: 1 },
    'packages/app/src/placement-rendering.ts': { branch: 3 },
    'packages/app/src/referenceable-spaces.ts': { branch: 4, calculation: 1 },
    'packages/app/src/resource-placement.ts': { branch: 9 },
    'packages/app/src/resource-rail-actions.tsx': { branch: 5 },
    'packages/app/src/resources-disclosure.ts': { branch: 3, 'render write': 3 },
    'packages/app/src/space-resource-targets.ts': { branch: 8, 'render write': 1 },
    'packages/app/src/use-authoring-availability.ts': { branch: 3, 'render write': 3 },
    'packages/plugin-image/src/view.tsx': { branch: 30, calculation: 2 },
    'packages/plugin-markdown/src/view.tsx': { branch: 1 },
    'packages/plugin-reference/src/view.tsx': { branch: 3 },
    'packages/plugin-space/src/view.tsx': { branch: 13, 'render write': 1, calculation: 3 },
    'packages/plugin-ur/src/view.tsx': { branch: 7 },
    'packages/react-flow-adapter/src/GraphHeadMarkers.tsx': { branch: 1 },
    'packages/react-flow-adapter/src/GraphHud.tsx': { branch: 7, calculation: 4 },
    'packages/react-flow-adapter/src/ResourceNode.tsx': { branch: 21, calculation: 13 },
    'packages/react-flow-adapter/src/RoutedEdge.tsx': { branch: 4 },
    'packages/react-flow-adapter/src/ZoomSlider.tsx': { calculation: 3 },
    'packages/react-flow-adapter/src/connection-target-proximity.tsx': { branch: 4 },
    'packages/resource-api/src/view/source-edited.tsx': { branch: 53, 'render write': 3 },
    'packages/ui/src/CanvasCommandToolbar.tsx': { branch: 1 },
    'packages/ui/src/ChoiceMenu.tsx': { branch: 2 },
    'packages/ui/src/EdgeTitle.tsx': { branch: 4 },
    'packages/ui/src/EdgeToolbar.tsx': { branch: 1 },
    'packages/ui/src/EntityActionsMenu.tsx': { branch: 6, calculation: 1, 'render write': 1 },
    'packages/ui/src/GraphHeadShape.tsx': { branch: 3 },
    'packages/ui/src/InlineTitleEditor.tsx': { branch: 12 },
    'packages/ui/src/MapTitle.tsx': { branch: 3 },
    'packages/ui/src/MarkdownSourceEditor.tsx': { branch: 4, calculation: 4 },
    'packages/ui/src/PaletteColorPicker.tsx': { branch: 4 },
    'packages/ui/src/PersistenceIndicator.tsx': { branch: 3, 'render write': 2 },
    'packages/ui/src/PluginResource.tsx': { branch: 8, calculation: 3 },
    'packages/ui/src/RailChoiceMenu.tsx': { branch: 2 },
    'packages/ui/src/ResourceEmbedding.tsx': { branch: 10 },
    'packages/ui/src/ResourceKindIcon.tsx': { branch: 7 },
    'packages/ui/src/ResourceRailActions.tsx': { branch: 2 },
    'packages/ui/src/ResourceSearchCombobox.tsx': { branch: 3 },
    'packages/ui/src/ResourceTextHost.tsx': { branch: 8 },
    'packages/ui/src/SpaceResourceSelectors.tsx': { branch: 18 },
    'packages/ui/src/Stage.tsx': { branch: 1 },
    'packages/ui/src/SwatchMenu.tsx': { branch: 1 },
    'packages/ui/src/components/field.tsx': { branch: 4 },
    'packages/ui/src/components/input-group.tsx': { branch: 2 },
    'packages/ui/src/components/kbd.tsx': { branch: 1 },
    'packages/ui/src/components/separator.tsx': { branch: 1 },
    'packages/ui/src/components/slider.tsx': { branch: 4 },
    'packages/ui/src/plugin-catalog.tsx': { branch: 4 },
  }),
);

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The name a function is known by: its own, or the variable it, or a call wrapping it, is bound to. */
function functionName(node: ts.SignatureDeclaration): string | undefined {
  if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node)) && node.name)
    return node.name.text;
  let at: ts.Node = node.parent;
  while (ts.isCallExpression(at) || ts.isParenthesizedExpression(at)) at = at.parent;
  return ts.isVariableDeclaration(at) && ts.isIdentifier(at.name) ? at.name.text : undefined;
}

const REACT_NAME = /^(?:use[A-Z]|[A-Z])/;

function isStringOperand(node: ts.Expression): boolean {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node)
  );
}

function isCollectionEmptiness(node: ts.BinaryExpression): boolean {
  return (
    ts.isPropertyAccessExpression(node.left) &&
    /^(?:length|size)$/.test(node.left.name.text) &&
    node.operatorToken.kind === ts.SyntaxKind.GreaterThanToken &&
    ts.isNumericLiteral(node.right) &&
    node.right.text === '0'
  );
}

function isRefIncrement(node: ts.BinaryExpression): boolean {
  return (
    node.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken &&
    ts.isPropertyAccessExpression(node.left) &&
    node.left.name.text === 'current' &&
    ts.isNumericLiteral(node.right) &&
    node.right.text === '1'
  );
}

function isCalculation(node: ts.Node): boolean {
  if (ts.isBinaryExpression(node))
    return (
      COUNTED_OPERATORS.has(node.operatorToken.kind) &&
      !isStringOperand(node.left) &&
      !isStringOperand(node.right) &&
      !isCollectionEmptiness(node) &&
      !isRefIncrement(node)
    );
  if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node))
    return (
      node.operator === ts.SyntaxKind.PlusPlusToken ||
      node.operator === ts.SyntaxKind.MinusMinusToken
    );
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === 'Math'
  );
}

function isMarkup(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node)) return isMarkup(node.expression);
  return ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node);
}

function isBranch(node: ts.Node): boolean {
  if (ts.isConditionalExpression(node))
    return !isMarkup(node.whenTrue) && !isMarkup(node.whenFalse);
  if (ts.isIfStatement(node)) {
    const statement = ts.isBlock(node.thenStatement)
      ? node.thenStatement.statements[0]
      : node.thenStatement;
    if (statement !== undefined && ts.isThrowStatement(statement)) return false;
  }
  return ts.isIfStatement(node) || ts.isSwitchStatement(node);
}

function callName(node: ts.CallExpression): string | undefined {
  const called = node.expression;
  if (ts.isIdentifier(called)) return called.text;
  if (ts.isPropertyAccessExpression(called)) return called.name.text;
  return undefined;
}

function stateSetter(node: ts.Node): string | undefined {
  if (!ts.isVariableDeclaration(node) || !ts.isArrayBindingPattern(node.name)) return undefined;
  const setter = node.name.elements[1];
  if (
    setter === undefined ||
    !ts.isBindingElement(setter) ||
    !ts.isIdentifier(setter.name) ||
    node.initializer === undefined ||
    !ts.isCallExpression(node.initializer) ||
    !/^(?:useState|useReducer)$/.test(callName(node.initializer) ?? '')
  )
    return undefined;
  return setter.name.text;
}

/** A call that installs an already-computed outcome only when its identity changes. */
function isIdentityApplication(node: ts.CallExpression): boolean {
  const { parent } = node;
  let statement: ts.Node = parent;
  if (!ts.isExpressionStatement(statement)) return false;
  if (ts.isBlock(statement.parent) && statement.parent.statements.length === 1)
    statement = statement.parent;
  const guard = statement.parent;
  const next = node.arguments[0];
  return (
    node.arguments.length === 1 &&
    next !== undefined &&
    ts.isIdentifier(next) &&
    ts.isIfStatement(guard) &&
    guard.thenStatement === statement &&
    guard.elseStatement === undefined &&
    ts.isBinaryExpression(guard.expression) &&
    guard.expression.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
    ts.isIdentifier(guard.expression.left) &&
    guard.expression.left.text === next.text &&
    ts.isIdentifier(guard.expression.right)
  );
}

interface DecisionSite {
  readonly kind: DecisionKind;
  readonly line: number;
}

function decisionsInReact(path: string, source: string): readonly DecisionSite[] {
  const kind = path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
  const sites: DecisionSite[] = [];
  const setters = new Map<ts.Node, Set<string>>();

  const add = (node: ts.Node, kind: DecisionKind): void => {
    sites.push({ kind, line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1 });
  };

  const visit = (
    node: ts.Node,
    owner: ts.Node | undefined,
    executingDuringRender: boolean,
  ): void => {
    const fn = ts.isFunctionLike(node);
    const root = fn && REACT_NAME.test(functionName(node) ?? '') && 'body' in node;
    const enclosing = root ? node : owner;
    // Memo initializers run during render. Effects and event callbacks do not.
    const render =
      root ||
      (executingDuringRender &&
        (!fn ||
          (ts.isCallExpression(node.parent) &&
            /^(?:useMemo|useState)$/.test(callName(node.parent) ?? ''))));
    if (enclosing !== undefined) {
      const setter = render ? stateSetter(node) : undefined;
      if (setter !== undefined) {
        const names = setters.get(enclosing) ?? new Set<string>();
        names.add(setter);
        setters.set(enclosing, names);
      }
      if (isCalculation(node)) add(node, 'calculation');
      if (isBranch(node)) add(node, 'branch');
      if (
        render &&
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        setters.get(enclosing)?.has(node.expression.text) &&
        !isIdentityApplication(node)
      )
        add(node, 'render write');
    }
    ts.forEachChild(node, (child) => {
      visit(child, enclosing, render);
    });
  };
  visit(file, undefined, false);
  return sites;
}

/** A package source file, tracked or not yet added, that can hold React: a `.tsx` file, or one importing `react`. */
function reactSources(): readonly string[] {
  const listed = execFileSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      'packages/*/src/*.ts',
      'packages/*/src/*.tsx',
    ],
    {
      cwd: repositoryRoot,
      encoding: 'utf8',
    },
  );
  return listed
    .split('\0')
    .filter(
      (path) =>
        path !== '' &&
        path !== 'packages/resource-api/src/view/testing.tsx' &&
        path !== 'packages/ui/src/icons.tsx',
    )
    .filter(
      (path) =>
        path.endsWith('.tsx') ||
        /from ['"]react['"]/.test(readFileSync(join(repositoryRoot, path), 'utf8')),
    );
}

function counted(): ReadonlyMap<string, readonly DecisionSite[]> {
  const found = new Map<string, readonly DecisionSite[]>();
  for (const path of reactSources()) {
    const sites = decisionsInReact(path, readFileSync(join(repositoryRoot, path), 'utf8'));
    if (sites.length > 0) found.set(path, sites);
  }
  return found;
}

describe('React applies decisions; pure functions make them (ADR 0184)', () => {
  it('finds calculations, branches and state writes but leaves markup and request counters alone', () => {
    const source = [
      'function width(a: number, b: number) { return a + b; }',
      'function useCap(zoom: number) {',
      '  const [last, setLast] = useState(0);',
      '  const next = decide(zoom, last);',
      '  if (next !== last) setLast(next);',
      '  if (zoom) setLast(zoom);',
      '  useEffect(() => { if (zoom) setLast(0); token.current += 1; }, [zoom]);',
      '  return useMemo(() => zoom ? Math.max(100 / zoom, 1) : 0, [zoom]);',
      '}',
      'const Canvas = memo(({ items }) => {',
      '  const label = `${items.length}` + "";',
      '  const any = items.length > 0;',
      '  return any ? <p>{label}</p> : null;',
      '});',
    ].join('\n');
    expect(decisionsInReact('fixture.tsx', source)).toEqual([
      { kind: 'branch', line: 5 },
      { kind: 'branch', line: 6 },
      { kind: 'render write', line: 6 },
      { kind: 'branch', line: 7 },
      { kind: 'branch', line: 8 },
      { kind: 'calculation', line: 8 },
      { kind: 'calculation', line: 8 },
    ]);
  });

  it('makes no decision inside React beyond each file’s ceiling, and the ceilings are tight', () => {
    const found = counted();
    const kinds: readonly DecisionKind[] = ['calculation', 'branch', 'render write'];
    const paths = new Set([...found.keys(), ...CEILING.keys()]);
    const differences = [...paths].flatMap((path) =>
      kinds.flatMap((kind) => {
        const sites = (found.get(path) ?? []).filter((site) => site.kind === kind);
        const ceiling = CEILING.get(path)?.[kind] ?? 0;
        if (sites.length === ceiling) return [];
        const change = sites.length > ceiling ? 'extract the decision' : 'lower the ceiling';
        return [
          `${path}: ${kind} ${String(sites.length)}/${String(ceiling)} at ${sites
            .map((site) => site.line)
            .join(', ')} — ${change}`,
        ];
      }),
    );
    expect(differences, 'Decide outside React (ADR 0184) and never raise a ceiling').toEqual([]);
  });
});
