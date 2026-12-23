/**
 * The MCP conformance session (`conformance/mcp/README.md`) run against a
 * server process: each message written as one line of standard input, each
 * request's answer read back from standard output, and every answer reduced
 * to what both runtimes must agree on. `crates/cli/tests/mcp.rs` reduces the
 * Rust binary's answers the same way.
 */
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { jsonValueSchema, parseJsonText, type JsonObject, type JsonValue } from '@project/core';
import { z } from 'zod';

/** One message the session sends; a notification has no answer. */
const stepSchema = z
  .object({
    note: z.string(),
    notification: z.boolean().optional(),
    method: z.string(),
    params: z.record(z.string(), jsonValueSchema).optional(),
    /**
     * The line sent in place of the message `method` and `params` make, for
     * bytes a JSON value cannot carry. Each character is one byte, as Latin-1
     * writes it, so `\u00ff` is the byte FF.
     */
    line: z.string().optional(),
    expect: jsonValueSchema.optional(),
  })
  .strict();

const stepsSchema = z.array(stepSchema).min(1);

/**
 * `steps` run on the session directory, and `emptyDirectorySteps` on a
 * directory that holds nothing, each against a server of its own.
 */
export const sessionSchema = z
  .object({ steps: stepsSchema, emptyDirectorySteps: stepsSchema })
  .strict();

export type Session = z.infer<typeof sessionSchema>;

/** The steps one server is sent. */
export type Steps = Session['steps'];

/** What the server said, besides each step's reduced answer. */
export interface SessionRun {
  /** Each step's reduced answer, `undefined` for a notification. */
  readonly answers: readonly (JsonValue | undefined)[];
  /** Standard output lines that answered no request. */
  readonly stray: readonly string[];
  readonly exitCode: number | null;
}

/**
 * A fresh directory for the session: `conformance/init/expected` copied to
 * `<parent>/space`, `<parent>/outside.txt` beside it for a path that leaves the
 * directory, `<parent>/space/outside-link.txt` a symbolic link to that file,
 * and `<parent>/empty`, which holds nothing. Answers the directory the
 * `steps` are run on; the `emptyDirectorySteps` are run on its sibling
 * `empty`.
 */
export const sessionDirectory = async (repositoryRoot: string): Promise<string> => {
  const parent = await mkdtemp(join(tmpdir(), 'infinity-cube-mcp-conformance-'));
  const directory = join(parent, 'space');
  await cp(join(repositoryRoot, 'conformance/init/expected'), directory, { recursive: true });
  await writeFile(join(parent, 'outside.txt'), 'outside\n');
  await symlink(join('..', 'outside.txt'), join(directory, 'outside-link.txt'));
  await mkdir(join(parent, 'empty'));
  return directory;
};

/** `value` with every occurrence of `directory` in a string written `{directory}`. */
const placed = (value: JsonValue, directory: string): JsonValue => {
  if (Array.isArray(value)) return value.map((item) => placed(item, directory));
  if (value instanceof Object) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, placed(item, directory)]),
    );
  }
  const text = z.string().safeParse(value);
  return text.success ? text.data.split(directory).join('{directory}') : value;
};

const toolResultSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  isError: z.boolean().optional(),
  structuredContent: z.record(z.string(), jsonValueSchema).optional(),
});

type ToolResult = z.infer<typeof toolResultSchema>;

/** Two JSON texts in UTF-16 code unit order, as `Array.prototype.sort` orders strings. */
const byText = (left: string, right: string): number => {
  if (left < right) return -1;
  return left > right ? 1 : 0;
};

/** A check's refusals in one order, so two answers compare as multisets. */
const sortedRefusals = (structured: JsonObject): JsonObject => {
  const { refusals } = structured;
  if (!Array.isArray(refusals)) return structured;
  const ordered = refusals
    .map((refusal) => ({ refusal, text: JSON.stringify(refusal) }))
    .sort((left, right) => byText(left.text, right.text))
    .map(({ refusal }) => refusal);
  return { ...structured, refusals: ordered };
};

/**
 * A tool's answer as the runtimes must agree on it: its text when it
 * succeeded, with structured content beside it when it carries one (a check's
 * outcome); a refusal's structured content alone (its kind and path, or a
 * check's outcome); and otherwise the protocol error code its text begins
 * with.
 */
const reducedToolResult = (result: ToolResult): JsonObject => {
  const isError = result.isError === true;
  const text = result.content.map((item) => item.text ?? '').join('');
  if (result.structuredContent !== undefined) {
    const structured = sortedRefusals(result.structuredContent);
    return isError ? { isError, structured } : { isError, text, structured };
  }
  if (!isError) return { isError, text };
  const code = /^MCP error (-?\d+):/u.exec(text)?.[1];
  return code === undefined ? { isError, text } : { isError, code: Number(code) };
};

const responseSchema = z.object({
  id: z.number(),
  result: jsonValueSchema.optional(),
  error: z.object({ code: z.number() }).optional(),
});

/** A response reduced: an error to its code alone, a tool's result as above, any other result whole. */
const reduced = (method: string, line: string): JsonValue | undefined => {
  const response = responseSchema.parse(parseJsonText(line));
  if (response.error !== undefined) return { error: { code: response.error.code } };
  if (method !== 'tools/call') return response.result;
  return reducedToolResult(toolResultSchema.parse(response.result));
};

/** `line` parsed as JSON, or `undefined` when it is not JSON. */
const jsonOrNothing = (line: string): JsonValue | undefined => {
  try {
    return parseJsonText(line);
  } catch {
    return undefined;
  }
};

/** The JSON-RPC message `step` sends as request `id`, which has no id when it is a notification. */
const messageOf = (step: Steps[number], id: number): JsonObject => {
  const message: JsonObject = { jsonrpc: '2.0' };
  if (step.notification !== true) message['id'] = id;
  message['method'] = step.method;
  if (step.params !== undefined) message['params'] = step.params;
  return message;
};

/**
 * Run `steps` against the server `argv` starts on `directory`, one message
 * at a time, then close its standard input and wait for it to exit and its
 * standard output to end. A run that fails kills the server and waits for it
 * to exit before it rejects.
 */
export const runSession = async (
  argv: readonly [string, ...string[]],
  steps: Steps,
  directory: string,
): Promise<SessionRun> => {
  const [program, ...args] = argv;
  const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  // `close` waits for standard output to end as well, so a line written as the
  // server shuts down is read before the run answers.
  const closed = new Promise<number | null>((resolve) => child.once('close', resolve));
  const lines = createInterface({ input: child.stdout });
  const waiting = new Map<number, (line: string) => void>();
  const stray: string[] = [];
  lines.on('line', (line) => {
    const id = z.object({ id: z.number() }).safeParse(jsonOrNothing(line));
    const answer = id.success ? waiting.get(id.data.id) : undefined;
    if (!id.success || answer === undefined) {
      stray.push(line);
      return;
    }
    waiting.delete(id.data.id);
    answer(line);
  });
  const answers: (JsonValue | undefined)[] = [];
  try {
    for (const [index, step] of steps.entries()) {
      const id = index + 1;
      const answered =
        step.notification === true
          ? undefined
          : new Promise<string>((resolve, reject) => {
              const timer = setTimeout(
                () => reject(new Error(`No answer to ${step.note}`)),
                20_000,
              );
              waiting.set(id, (line) => {
                clearTimeout(timer);
                resolve(line);
              });
            });
      child.stdin.write(
        step.line === undefined
          ? `${JSON.stringify(messageOf(step, id))}\n`
          : Buffer.from(`${step.line}\n`, 'latin1'),
      );
      if (answered === undefined) {
        answers.push(undefined);
      } else {
        const answer = reduced(step.method, await answered);
        answers.push(answer === undefined ? undefined : placed(answer, directory));
      }
    }
    child.stdin.end();
    return { answers, stray, exitCode: await closed };
  } finally {
    // Nothing is left to kill once a run has ended: `closed` has settled.
    child.kill('SIGKILL');
    await closed;
  }
};
