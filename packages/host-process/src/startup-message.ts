import { z } from 'zod';

/**
 * The one JSON line a host writes to standard output once it can be reached,
 * or once it knows it cannot run (Storage ST-120): `listening` with its
 * loopback port, or `refused` with why. `conformance/http/README.md` states it
 * as part of the HTTP conformance contract.
 */
export const listeningMessageSchema = z.object({
  kind: z.literal('listening'),
  port: z.number().int().min(1).max(65_535),
});

export const refusedMessageSchema = z.object({ kind: z.literal('refused'), message: z.string() });

export const startupMessageSchema = z.discriminatedUnion('kind', [
  listeningMessageSchema,
  refusedMessageSchema,
]);

export type StartupMessage = z.infer<typeof startupMessageSchema>;

/** Reads one line of standard output as a startup message, or `undefined` for any other line. */
export type StartupMessageReader<M extends StartupMessage> = (line: string) => M | undefined;

/**
 * A reader for a startup message `schema` describes: the protocol's own, or an
 * extension of it, as the HTTP conformance suite adds the desktop sidecar's
 * launch secret to `listening` (`test/unit/http-conformance-host-process.test.ts`
 * reads every sidecar announcement through it). A key the schema does not name
 * is dropped.
 */
export const startupMessageReader =
  <M extends StartupMessage>(
    schema: z.ZodType<M, z.ZodTypeDef, unknown>,
  ): StartupMessageReader<M> =>
  (line) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return undefined;
    }
    const message = schema.safeParse(parsed);
    return message.success ? message.data : undefined;
  };

/** Reads a line as the protocol's own startup message. */
export const readStartupMessage: StartupMessageReader<StartupMessage> =
  startupMessageReader(startupMessageSchema);
