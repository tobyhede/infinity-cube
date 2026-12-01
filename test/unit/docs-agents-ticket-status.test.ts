import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { trackedFiles } from '../support/structural-scan';

/**
 * AGENTS.md and `docs/agents/*.md` state build status, and some of it waits on
 * a `.scratch` ticket: a thing is unbuilt "until" a cited ticket lands, it
 * "waits on" a cited ticket, a cited ticket's work is "being built", or an
 * entry points at its "Open:" ticket. Once that ticket's `Status:` says it is
 * closed, the sentence is false, and nothing but a reader notices. This reads
 * every such citation and fails when the ticket it waits on is closed.
 *
 * Three scopes, because the claims are written differently. "until" and
 * "waits on" name their ticket in the same sentence. "being built" is a status
 * written in an entry's lead, with the ticket cited later in the same bullet,
 * its sub-bullets or its paragraph. "Open:" is followed directly by its ticket.
 */

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

/** The agent docs this guard reads. */
const isAgentDoc = (file: string): boolean =>
  file === 'AGENTS.md' || /^docs\/agents\/[^/]+\.md$/.test(file);

/**
 * A cited ticket, in either form the docs write it: the full file
 * (`.scratch/x/issues/02-slug.md`) or its number alone (`.scratch/x/issues/02`).
 * A spec or a directory carries no `Status:` and is not a ticket.
 */
const TICKET_CITATION = /\.scratch\/([a-z0-9-]+)\/issues\/(\d+)(?:-[a-z0-9-]+)?(?:\.md)?/g;

type Claim = 'until' | 'waits on' | 'being built' | 'open';

interface TicketCitation {
  readonly doc: string;
  readonly claim: Claim;
  /** The citation as written. */
  readonly cited: string;
  readonly feature: string;
  readonly number: string;
}

/**
 * A top-level bullet, a numbered step, a table row or a paragraph: each starts
 * a new entry. An indented sub-bullet stays in its parent's entry.
 */
const entriesOf = (text: string): readonly string[] =>
  text.split(/\n\s*\n|\n(?=(?:[-*]\s|\d+\.\s|\|))/);

/**
 * Sentences end at `.`, `!` or `?` followed by space and a capital, a digit, a
 * backtick, a bracket or bold, except after "e.g." and "i.e.". A cited path's
 * own dots are never followed by a space. A sub-bullet starts a new sentence.
 */
const sentencesOf = (entry: string): readonly string[] =>
  entry.split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e)\.)\s+(?=[A-Z0-9*`([])|\n(?=\s*[-*]\s)/);

/** "Open:" immediately followed by the ticket it points at, backticked or not. */
const OPEN_POINTER = /\bOpen:\s*`?(\.scratch\/[^\s`]+)/g;

const ticketsIn = (doc: string, claim: Claim, text: string): readonly TicketCitation[] =>
  [...text.matchAll(TICKET_CITATION)].map((match) => ({
    doc,
    claim,
    cited: match[0],
    feature: match[1] ?? '',
    number: match[2] ?? '',
  }));

/** The ticket each "Open:" pointer in a text names. */
const openPointersIn = (doc: string, text: string): readonly TicketCitation[] =>
  [...text.matchAll(OPEN_POINTER)].flatMap((match) => ticketsIn(doc, 'open', match[1] ?? ''));

/**
 * Every ticket cited by an "until" or "waits on" sentence, a "being built"
 * entry, or an "Open:" pointer, of one doc.
 */
const pendingCitations = (doc: string, text: string): readonly TicketCitation[] =>
  entriesOf(text).flatMap((entry) => [
    ...(/\bbeing built\b/i.test(entry) ? ticketsIn(doc, 'being built', entry) : []),
    ...openPointersIn(doc, entry),
    ...sentencesOf(entry).flatMap((sentence) => [
      ...(/\buntil\b/i.test(sentence) ? ticketsIn(doc, 'until', sentence) : []),
      ...(/\bwaits on\b/i.test(sentence) ? ticketsIn(doc, 'waits on', sentence) : []),
    ]),
  ]);

/**
 * A ticket's status, in both spellings the tracker uses: bare `Status: resolved`
 * and bold `**Status:** resolved` in the existing local records. The colon
 * and the space after it are required, so a line merely beginning with the
 * word is not a status.
 */
const STATUS_LINE = /^\*{0,2}Status:\*{0,2}[ \t]+\**([A-Za-z-]+)/im;

const ticketStatus = (ticket: string): string | null =>
  STATUS_LINE.exec(ticket)?.[1]?.toLowerCase() ?? null;

/** The statuses that close a ticket: its work landed, or it never will. */
const CLOSED_STATUSES = new Set([
  'resolved',
  'done',
  'implemented',
  'built',
  'wontfix',
  'superseded',
]);

/** Reads a cited ticket's text, or answers `null` when no ticket has that number. */
type TicketReader = (citation: TicketCitation) => string | null;

/** Every citation that waits on a ticket which is closed or does not exist. */
const staleCitationFaults = (
  citations: readonly TicketCitation[],
  readTicket: TicketReader,
): string[] =>
  citations.flatMap((citation) => {
    const where = `${citation.doc} says "${citation.claim}" citing ${citation.cited}`;
    const ticket = readTicket(citation);
    if (ticket === null) return [`${where}, which names no ticket`];
    const status = ticketStatus(ticket);
    return status !== null && CLOSED_STATUSES.has(status) ? [`${where}, which is ${status}`] : [];
  });

const trackedTicketReader =
  (tracked: readonly string[]): TicketReader =>
  ({ feature, number }) => {
    const prefix = `.scratch/${feature}/issues/${number}-`;
    const file = tracked.find((path) => path.startsWith(prefix) && path.endsWith('.md'));
    return file === undefined ? null : readFileSync(join(repoRoot, file), 'utf8');
  };

describe('an agent doc never waits on a closed ticket', () => {
  const tracked = trackedFiles();
  const docs = tracked.filter(isAgentDoc);

  it('reads AGENTS.md and the docs/agents guides', () => {
    // A filter that quietly stopped matching would pass every doc forever.
    expect(docs).toContain('AGENTS.md');
    expect(docs).toContain('docs/agents/workflow.md');
  });

  it('cites no closed ticket beside "until", "waits on", "being built" or "Open:"', () => {
    const citations = docs.flatMap((doc) =>
      pendingCitations(doc, readFileSync(join(repoRoot, doc), 'utf8')),
    );

    expect(staleCitationFaults(citations, trackedTicketReader(tracked))).toEqual([]);
  });
});

/** The guard above is only as sharp as the reading under it. */
describe('the ticket-status guard', () => {
  const tickets = new Map([
    ['size/02', '# 02: Resize\n\n**Status:** resolved\n'],
    ['seams/01', '# 01: One module\n\nStatus: done\n'],
    ['auto-arrange/01', '# 01: Auto-arrange\n\nStatus: ready-for-agent\n'],
    ['closed/01', '# 01: Dropped\n\nStatus: wontfix\n'],
    ['closed/02', '# 02: Replaced\n\n**Status:** superseded\n'],
    ['closed/03', '# 03: Landed\n\nStatus: implemented\n'],
    ['closed/04', '# 04: Landed\n\nStatus: built\n'],
  ]);
  const readFixture: TicketReader = ({ feature, number }) =>
    tickets.get(`${feature}/${number}`) ?? null;

  it('reads both spellings of the status line', () => {
    expect(ticketStatus('**Status:** resolved')).toBe('resolved');
    expect(ticketStatus('Status: resolved')).toBe('resolved');
    expect(ticketStatus('**Status:** ready-for-agent')).toBe('ready-for-agent');
    expect(ticketStatus('Statuses are listed below.')).toBeNull();
  });

  it('fails "until" paired with a resolved ticket', () => {
    const doc =
      '- **ADR 0122 — built, bar the control.** The draft previews one rect; it is offered only on an Open Resource until `.scratch/size/issues/02` offers it on the selected one.';

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "until" citing .scratch/size/issues/02, which is resolved',
    ]);
  });

  it('fails "being built" paired with a resolved ticket cited later in the entry', () => {
    const doc =
      '- **ADR 0064 — being built.** Open and Close author Open alone. Delivery: `.scratch/seams/issues/01-one-module.md`.';

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "being built" citing .scratch/seams/issues/01-one-module.md, which is done',
    ]);
  });

  it('fails "waits on" paired with a resolved ticket', () => {
    const doc =
      'The resize control is offered only on an Open Resource. Offering it on the selected one waits on `.scratch/size/issues/02`.';

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "waits on" citing .scratch/size/issues/02, which is resolved',
    ]);
  });

  it('keeps "waits on" to its own sentence', () => {
    const doc = 'Undo waits on history. The resize control is built (`.scratch/size/issues/02`).';

    expect(pendingCitations('AGENTS.md', doc)).toEqual([]);
  });

  it('passes "until" paired with an open ticket', () => {
    const doc = 'Auto-arrange is not built until `.scratch/auto-arrange/issues/01` lands.';

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([]);
  });

  it('passes a resolved ticket cited as provenance, with no pending claim', () => {
    const doc = [
      '- The resize control is offered on the selected Resource (`.scratch/size/issues/02`).',
      '',
      'Built until recently, but this sentence cites nothing.',
    ].join('\n');

    expect(pendingCitations('AGENTS.md', doc)).toEqual([]);
  });

  it('keeps "until" to its own table row', () => {
    const doc = [
      '| A1 | Waiting until later | Cost |',
      '| A2 | An engine at render | Survives only in `.scratch/size/issues/02` |',
    ].join('\n');

    expect(pendingCitations('AGENTS.md', doc)).toEqual([]);
  });

  it('keeps "until" to its own sentence', () => {
    const doc =
      'Undo waits until history exists. The resize control is built (`.scratch/size/issues/02`).';

    expect(pendingCitations('AGENTS.md', doc)).toEqual([]);
  });

  it('fails "until" paired with a ticket the tracker has closed by any closing status', () => {
    const doc = [
      'Not built until `.scratch/closed/issues/01` lands.',
      '',
      'Not built until `.scratch/closed/issues/02` lands.',
      '',
      'Not built until `.scratch/closed/issues/03` lands.',
      '',
      'Not built until `.scratch/closed/issues/04` lands.',
    ].join('\n');

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "until" citing .scratch/closed/issues/01, which is wontfix',
      'AGENTS.md says "until" citing .scratch/closed/issues/02, which is superseded',
      'AGENTS.md says "until" citing .scratch/closed/issues/03, which is implemented',
      'AGENTS.md says "until" citing .scratch/closed/issues/04, which is built',
    ]);
  });

  it('fails an "Open:" pointer to a resolved ticket', () => {
    const doc =
      '- **ADR 0095 — one repository — built.** The SQL guide. Open: `.scratch/size/issues/02`.';

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "open" citing .scratch/size/issues/02, which is resolved',
    ]);
  });

  it('reads a "being built" entry together with its indented sub-bullets', () => {
    const doc = [
      '- **ADR 0064 — being built.** Open and Close author Open alone.',
      '  - Delivery: `.scratch/seams/issues/01-one-module.md`.',
    ].join('\n');

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "being built" citing .scratch/seams/issues/01-one-module.md, which is done',
    ]);
  });

  it('ends an "until" sentence before a sentence that starts with a digit', () => {
    const doc =
      'Undo waits until history exists. 3 Resources are built by `.scratch/size/issues/02`.';

    expect(pendingCitations('AGENTS.md', doc)).toEqual([]);
  });

  it('keeps an "e.g." citation in its "until" sentence', () => {
    const doc = 'Not built until a later ticket lands, e.g. `.scratch/size/issues/02`.';

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "until" citing .scratch/size/issues/02, which is resolved',
    ]);
  });

  it('reports a citation that names no ticket', () => {
    const doc = 'Not built until `.scratch/missing/issues/09` lands.';

    expect(staleCitationFaults(pendingCitations('AGENTS.md', doc), readFixture)).toEqual([
      'AGENTS.md says "until" citing .scratch/missing/issues/09, which names no ticket',
    ]);
  });
});
