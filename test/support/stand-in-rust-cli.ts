import { z } from 'zod';

/**
 * A stand-in for the `infinity-cube` CLI under Node, so a test of the hosts
 * that start it needs no Rust build. `init <dir>` writes `aggregate.json`;
 * `migrate` appends a line to the file its `STAND_IN_MIGRATED` names. A file
 * `STAND_IN_INITIALIZED` names is given each directory `init` wrote. `run
 * <dir>` and `serve --store <store>` announce themselves and answer every
 * request with {@link standInAnswerSchema}, `run` having written an Edit into
 * the directory it runs. SIGINT stops it, exiting zero; a second exits one, as
 * the real one does (Storage ST-63). A file `STAND_IN_STOPPED` names is given
 * `stopped` as it exits zero, which one that is killed never writes. A request
 * to `/api/exit` ends it unasked.
 */
const STAND_IN = String.raw`
const fs = require('node:fs');
const path = require('node:path');
const [verb, ...rest] = process.argv.slice(1);
if (process.env.STAND_IN_REFUSE === verb) {
  console.error('refused, says the stand-in');
  console.log(JSON.stringify({ kind: 'refused', message: verb + ' refused' }));
  process.exit(1);
}
if (verb === 'init') {
  fs.mkdirSync(rest[0], { recursive: true });
  fs.writeFileSync(path.join(rest[0], 'aggregate.json'), '{"initialized":true}');
  if (process.env.STAND_IN_INITIALIZED) fs.appendFileSync(process.env.STAND_IN_INITIALIZED, rest[0] + '\n');
  process.exit(0);
}
if (verb === 'migrate') {
  fs.appendFileSync(process.env.STAND_IN_MIGRATED, rest.join(' ') + ' ' + process.env.SQLITE_PATH + '\n');
  process.exit(0);
}
if (verb === 'run') {
  if (!rest.includes('--no-open')) process.exit(2);
  fs.writeFileSync(path.join(rest[0], 'edited.json'), '{}');
}
const portOption = rest.indexOf('--port');
const askedPort = portOption === -1 ? null : Number(rest[portOption + 1]);
const server = require('node:http').createServer((request, response) => {
  if (request.url === '/api/exit') process.exit(7);
  response.end(JSON.stringify({
    pid: process.pid,
    verb,
    subject: verb === 'run' ? rest[0] : rest[rest.indexOf('--store') + 1],
    sqlitePath: process.env.SQLITE_PATH ?? null,
    cwd: process.cwd(),
    askedPort,
  }));
});
server.listen(askedPort ?? 0, '127.0.0.1', () => {
  console.error('the stand-in is serving');
  console.log(JSON.stringify({ kind: 'listening', port: server.address().port }));
});
let stopping = false;
process.on('SIGINT', () => {
  if (stopping) process.exit(1);
  stopping = true;
  setTimeout(() => {
    if (process.env.STAND_IN_STOPPED) fs.appendFileSync(process.env.STAND_IN_STOPPED, 'stopped');
    process.exit(0);
  }, 100);
});
`;

/** The stand-in as a program and its leading arguments. */
export const STAND_IN_RUST_CLI = [process.execPath, '-e', STAND_IN] as const;

/** What a listening stand-in answers. */
export const standInAnswerSchema = z.object({
  pid: z.number().int(),
  verb: z.enum(['run', 'serve']),
  /** The directory it runs, or the store it serves. */
  subject: z.string(),
  sqlitePath: z.string().nullable(),
  cwd: z.string(),
  /** The port `--port` named, or `null` when the stand-in was left to pick one. */
  askedPort: z.number().int().nullable(),
});

export type StandInAnswer = z.infer<typeof standInAnswerSchema>;

export const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
