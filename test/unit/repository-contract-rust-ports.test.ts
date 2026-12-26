import { describe, expect, it } from 'vitest';
import { casesOf, filesUnder, markedIn, readRepositoryFile } from '../support/case-names';

/*
 * The memory repository a mount runs on is held to the repository contract
 * (`test/support/repository-contract.ts`), and the Rust host's stores to a
 * Rust port of each of its cases, carrying the line `// Case: <name>` in
 * `crates/host/tests/repository_contract/`. So a mounted page and the Rust
 * host cannot come to mean different things by one Edit. The Rust table runs
 * further cases of its own, unmarked: what only a database can hold.
 *
 * A contract case's name is its `it`'s first argument with the leading
 * `${name} ` (the harness's store name) dropped and any other substitution
 * written `*`. A case written once and run for several values names each
 * value: its Rust ports carry `// Case: <name> (<value>)`, one per value.
 */

const CONTRACT = 'test/support/repository-contract.ts';

/** Each contract case written once and run for several values, with its values. */
const VALUES = new Map<string, readonly string[]>([
  [
    'refuses a replacement that repeats a * identity, keeping the stored aggregate',
    ['Space', 'Resource'],
  ],
]);

/** A contract case's name, the harness's store name dropped. */
const contractName = (written: string): string =>
  written.startsWith('* ')
    ? written.slice(2)
    : `<contract case not led by its store name: ${written}>`;

/** The contract's cases, each written once. */
const CONTRACT_CASES = casesOf(CONTRACT).map(contractName);

/** The contract's cases as they run: each value of a looped case named apart. */
const CONTRACT_RUNS = CONTRACT_CASES.flatMap(
  (name) => VALUES.get(name)?.map((value) => `${name} (${value})`) ?? [name],
);

/** The module whose `repository_cases!` table runs the contract's Rust cases. */
const CONTRACT_TABLE = 'crates/host/tests/repository_contract/mod.rs';

/** The database stores' `Harness`es, each of which runs the table. */
const DATABASE_HARNESSES = [
  'crates/host/tests/sqlite_contract.rs',
  'crates/host/tests/postgres.rs',
] as const;

/**
 * Whether `source`, a store's `Harness`, runs the table once, in the form
 * that fails a case its harness cannot provide a member for, rather than
 * reporting a skip. Only then does every `// Case:` line port a case that runs on that
 * store: a member SQLite cannot provide fails the case at run time, whichever
 * way the member answers so, until the cases needing it are exemptions.
 */
const runsEveryMember = (source: string): boolean =>
  /^repository_cases!\(\s*[^,()]+,\s*every_member\s*(?:,\s*#\[[^\]]*\]\s*)*,?\s*\);$/mu.test(
    source,
  ) && source.split('repository_cases!').length === 2;

/** The SQL repository, whose Resource writes a test records. */
const SQL_REPOSITORY = 'crates/host/src/sql.rs';

/**
 * The functions of the SQL repository that may ask the store of statements to
 * write a Resource row, each with the statement it may ask for: the two that
 * record the write, and the recreation hook, whose writes are a test's own.
 */
const RESOURCE_WRITERS: ReadonlyMap<string, readonly string[]> = new Map([
  ['insert_resource', ['insert_resource']],
  ['upsert_resource', ['upsert_resource']],
  ['recreate_before_row_lock', ['insert_resource']],
]);

/**
 * Each line of `source`, the file `file`, asking the store to write a
 * Resource row from a function `RESOURCE_WRITERS` does not allow it in: a
 * write `take_resource_writes` would not answer.
 */
const unrecordedResourceWrites = (file: string, source: string): string[] => {
  let within = '<no function>';
  return source.split('\n').flatMap((line, index) => {
    within = /^\s*(?:pub(?:\([^)]*\))? )?(?:async )?fn (\w+)/u.exec(line)?.[1] ?? within;
    const statement = /\bS::(insert_resource|upsert_resource)\(/u.exec(line)?.[1];
    return statement === undefined || RESOURCE_WRITERS.get(within)?.includes(statement) === true
      ? []
      : [`${file}:${String(index + 1)} in \`${within}\`: ${line.trim()}`];
  });
};

/** The contract's Rust case files, each a group of the table, by group. */
const CONTRACT_GROUPS = filesUnder('crates/host/tests/repository_contract', (name) =>
  name.endsWith('.rs'),
)
  .filter((file) => file !== CONTRACT_TABLE)
  .map((file) => ({ group: file.replace(/^.*\/(.+)\.rs$/u, '$1'), file }));

/** The cases a `repository_cases!` table in `source` runs, each `group::case`. */
const tableOf = (source: string): string[] => {
  const begin = source.indexOf('// table:begin');
  const end = source.indexOf('// table:end');
  if (begin === -1 || end < begin) return ['<no table between its markers>'];
  let group = '';
  return source
    .slice(begin, end)
    .split('\n')
    .slice(1)
    .flatMap((written) => {
      const line = written.trim().replace(/,$/u, '');
      if (line.endsWith(' {')) {
        group = line.slice(0, -2);
        return [];
      }
      return line === '' || line === '}' ? [] : [`${group}::${line}`];
    });
};

/**
 * The function each `// Case:` line in `source`, the file of `group`, sits
 * above, each `group::function`, with only comment lines between them.
 */
const markedFunctionsOf = (group: string, source: string): string[] => {
  const functions: string[] = [];
  let marked = false;
  for (const line of source.split('\n').map((written) => written.trim())) {
    if (line.startsWith('// Case: ')) {
      marked = true;
    } else if (line.startsWith('//')) {
      // a comment line between a mark and its function
    } else if (marked) {
      const name = /^pub async fn (\w+)/u.exec(line)?.[1];
      functions.push(
        name === undefined ? `<a mark in ${group} above no case>` : `${group}::${name}`,
      );
      marked = false;
    }
  }
  if (marked) functions.push(`<a mark in ${group} above no case>`);
  return functions;
};

/** The marked functions of `groups` that `table` does not run. */
const unrun = (
  table: readonly string[],
  groups: readonly { readonly group: string; readonly source: string }[],
): string[] =>
  groups
    .flatMap(({ group, source }) => markedFunctionsOf(group, source))
    .filter((name) => !table.includes(name));

/** What is wrong with `marked`, the cases Rust tests mark, against `runs`, the contract's. */
const findings = (runs: readonly string[], marked: readonly string[]) => ({
  unported: runs.filter((run) => !marked.includes(run)),
  unknownMarks: marked.filter((mark) => !runs.includes(mark)),
});

describe('the repository contract', () => {
  it('leads each case with the store name, and names it once', () => {
    expect(CONTRACT_CASES.length).toBeGreaterThan(50);
    expect(CONTRACT_CASES.filter((name) => name.startsWith('<'))).toEqual([]);
    expect(CONTRACT_RUNS.filter((run, index) => CONTRACT_RUNS.indexOf(run) !== index)).toEqual([]);
  });

  it('names each value of a case that runs for several, and only those', () => {
    expect(CONTRACT_CASES.filter((name) => name.includes('*'))).toEqual([...VALUES.keys()]);
  });
});

describe('the Rust stores', () => {
  const found = findings(CONTRACT_RUNS, markedIn(CONTRACT_GROUPS.map(({ file }) => file)));

  it('port every contract case', () => {
    expect(found.unported).toEqual([]);
  });

  it('mark only contract cases', () => {
    expect(found.unknownMarks).toEqual([]);
  });

  it('run every case they mark, through the table', () => {
    const table = tableOf(readRepositoryFile(CONTRACT_TABLE));
    expect(table.length).toBeGreaterThan(70);
    expect(CONTRACT_GROUPS.map(({ group }) => group)).toContain('commits');
    expect(
      unrun(
        table,
        CONTRACT_GROUPS.map(({ group, file }) => ({ group, source: readRepositoryFile(file) })),
      ),
    ).toEqual([]);
  });

  it.each(DATABASE_HARNESSES)('run the whole table on a database, in %s', (file) => {
    expect(runsEveryMember(readRepositoryFile(file))).toBe(true);
  });

  it('ask the store to write a Resource row only where the write is recorded', () => {
    const source = readRepositoryFile(SQL_REPOSITORY);
    expect(source).toContain('S::insert_resource(');
    expect(source).toContain('S::upsert_resource(');
    expect(unrecordedResourceWrites(SQL_REPOSITORY, source)).toEqual([]);
  });
});

describe('the port check', () => {
  it('finds a case with no port, and a mark naming no case', () => {
    expect(findings(['ported'], ['ported'])).toEqual({ unported: [], unknownMarks: [] });
    expect(findings(['ported', 'left'], ['ported', 'gone'])).toEqual({
      unported: ['left'],
      unknownMarks: ['gone'],
    });
  });

  it('finds a table run in the form that fails a case its harness cannot provide for', () => {
    expect(runsEveryMember('repository_cases!(super::Sqlite, every_member);')).toBe(true);
    expect(runsEveryMember('repository_cases!(super::Sqlite);')).toBe(false);
    expect(
      runsEveryMember(
        'repository_cases!(\n    super::Postgres,\n    every_member,\n    #[ignore = "needs PostgreSQL"]\n);',
      ),
    ).toBe(true);
    expect(
      runsEveryMember(
        'repository_cases!(\n    super::Postgres,\n    #[ignore = "needs PostgreSQL"]\n);',
      ),
    ).toBe(false);
    expect(runsEveryMember('// repository_cases!(super::Sqlite, every_member);')).toBe(false);
    expect(
      runsEveryMember(
        'repository_cases!(super::Sqlite, every_member);\nrepository_cases!(super::Sqlite);',
      ),
    ).toBe(false);
  });

  it('finds a Resource write the repository does not record, naming its line', () => {
    const source = [
      'async fn insert_resource(',
      '    S::insert_resource(connection, resource).await',
      'async fn upsert_resource(',
      '    S::upsert_resource(connection, resource).await',
      '    async fn recreate_before_row_lock(',
      '        S::insert_resource(connection, resource).await?;',
      '        S::upsert_resource(connection, resource).await?;',
      'pub(crate) async fn write_created(',
      '    self.insert_resource(connection, resource).await?;',
      '    S::insert_resource(connection, resource).await?;',
    ].join('\n');
    expect(unrecordedResourceWrites('sql.rs', source)).toEqual([
      'sql.rs:7 in `recreate_before_row_lock`: S::upsert_resource(connection, resource).await?;',
      'sql.rs:10 in `write_created`: S::insert_resource(connection, resource).await?;',
    ]);
  });

  it('finds a marked case the table does not run, and a mark above no case', () => {
    const table = tableOf('// table:begin\n  commits {\n    listed,\n  }\n  // table:end');
    expect(table).toEqual(['commits::listed']);
    const source = [
      '// Case: one',
      '/// Its doc.',
      'pub async fn listed<H: Harness>(harness: &mut H) -> Ran {',
      '// Case: two',
      'pub async fn dropped<H: Harness>(',
      '// Case: three',
      'fn helper() {}',
      'pub async fn unmarked<H: Harness>(',
    ].join('\n');
    expect(unrun(table, [{ group: 'commits', source }])).toEqual([
      'commits::dropped',
      '<a mark in commits above no case>',
    ]);
    expect(unrun(table, [{ group: 'commits', source: '// Case: last' }])).toEqual([
      '<a mark in commits above no case>',
    ]);
  });
});
