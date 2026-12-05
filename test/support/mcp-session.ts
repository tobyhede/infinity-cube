/**
 * The MCP conformance session (`conformance/mcp/README.md`) run against a
 * server process: each message written as one line of standard input, each
 * request's answer read back from standard output, and every answer reduced
 * to what both runtimes must agree on. `crates/cli/tests/mcp.rs` reduces the
 * Rust binary's answers the same way.
 */
import { spawn } from 'node:child_process';
import { cp, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';

/** One message the session sends; a notification has no answer. */
const stepSchema = z
  .object({
    note: z.string(),
    notification: z.boolean().optional(),
    method: z.string(),
    params: z.record(z.string(), z.unknown()).optional(),
    expect: z.unknown().optional(),
  })
  .strict();

export const sessionSchema = z.object({ steps: z.array(stepSchema).min(1) }).strict();

export type Session = z.infer<typeof sessionSchema>;

/** What the server said, besides each step's reduced answer. */
export interface SessionRun {
  /** Each step's reduced answer, `undefined` for a notification. */
  readonly answers: readonly unknown[];
  /** Standard output lines that answered no request. */
  readonly stray: readonly string[];
  readonly exitCode: number | null;
}

/**
 * A fresh directory for the session: `conformance/init/expected` copied to
 * `<parent>/space`, and `<parent>/outside.txt` beside it for a path that
 * leaves the directory. Answers the directory the server is started on.
 */
export const sessionDirectory = async (repositoryRoot: string): Promise<string> => {
  const parent = await mkdtemp(join(tmpdir(), 'infinity-cube-mcp-conformance-'));
  const directory = join(parent, 'space');
  await cp(join(repositoryRoot, 'conformance/init/expected'), directory, { recursive: true });
  await writeFile(join(parent, 'outside.txt'), 'outside\n');
  return directory;
};

/** `value` with every occurrence of `directory` in a string written `{directory}`. */
const placed = (value: unknown, directory: string): unknown => {
  if (typeof value === 'string') return value.split(directory).join('{directory}');
  if (Array.isArray(value)) return value.map((item) => placed(item, directory));
  if (value instanceof Object) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, placed(item, directory)]),
    );
  }
  return value;
};

const toolResultSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  isError: z.boolean().optional(),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
});

/** A check's refusals in one order, so two answers compare as multisets. */
const sortedRefusals = (structured: Record<string, unknown>): Record<string, unknown> => {
  const { refusals } = structured;
  if (!Array.isArray(refusals)) return structured;
  return {
    ...structured,
    refusals: refusals
      .map((refusal) => JSON.stringify(refusal))
      .sort()
      .map((refusal) => JSON.parse(refusal) as unknown),
  };
};

/**
 * A tool's answer as the runtimes must agree on it: structured content when it
 * carries one (a refusal's kind and path, a check's outcome), its text when it
 * succeeded, and otherwise the protocol error code its text begins with.
 */
const reducedToolResult = (result: unknown): unknown => {
  const parsed = toolResultSchema.parse(result);
  const isError = parsed.isError === true;
  if (parsed.structuredContent !== undefined) {
    return { isError, structured: sortedRefusals(parsed.structuredContent) };
  }
  const text = parsed.content.map((item) => item.text ?? '').join('');
  if (!isError) return { isError, text };
  const code = /^MCP error (-?\d+):/u.exec(text)?.[1];
  return code === undefined ? { isError, text } : { isError, code: Number(code) };
};

const responseSchema = z.object({
  id: z.number(),
  result: z.unknown().optional(),
  error: z.object({ code: z.number() }).optional(),
});

/** A response reduced: an error to its code alone, a tool's result as above, any other result whole. */
const reduced = (method: string, line: string): unknown => {
  const response = responseSchema.parse(JSON.parse(line));
  if (response.error !== undefined) return { error: { code: response.error.code } };
  return method === 'tools/call' ? reducedToolResult(response.result) : response.result;
};

/**
 * Run `session` against the server `argv` starts on `directory`, one message
 * at a time, then close its standard input and wait for it to exit.
 */
export const runSession = async (
  argv: readonly [string, ...string[]],
  session: Session,
  directory: string,
): Promise<SessionRun> => {
  const [program, ...args] = argv;
  const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  const exited = new Promise<number | null>((resolve) => child.once('exit', resolve));
  const lines = createInterface({ input: child.stdout });
  const waiting = new Map<number, (line: string) => void>();
  const stray: string[] = [];
  lines.on('line', (line) => {
    const id = z.object({ id: z.number() }).safeParse(safeJson(line));
    const answer = id.success ? waiting.get(id.data.id) : undefined;
    if (answer === undefined) stray.push(line);
    else answer(line);
  });
  const answers: unknown[] = [];
  for (const [index, step] of session.steps.entries()) {
    const id = index + 1;
    const message = {
      jsonrpc: '2.0',
      ...(step.notification === true ? {} : { id }),
      method: step.method,
      ...(step.params === undefined ? {} : { params: step.params }),
    };
    const answered =
      step.notification === true
        ? undefined
        : new Promise<string>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`No answer to ${step.note}`)), 20_000);
            waiting.set(id, (line) => {
              clearTimeout(timer);
              resolve(line);
            });
          });
    child.stdin.write(`${JSON.stringify(message)}\n`);
    answers.push(
      answered === undefined ? undefined : placed(reduced(step.method, await answered), directory),
    );
  }
  child.stdin.end();
  return { answers, stray, exitCode: await exited };
};

const safeJson = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};
