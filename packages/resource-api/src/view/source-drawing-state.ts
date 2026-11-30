import type { SourceDrawing, SourceScheme } from './source-edited';

export interface Drawn<A> {
  readonly text: string;
  readonly scheme: SourceScheme;
  readonly drawing: A;
}

const drawnFrom = <A>(drawn: Drawn<A> | null, text: string, scheme: SourceScheme): A | null =>
  drawn !== null && drawn.text === text && drawn.scheme === scheme ? drawn.drawing : null;

interface SourceDrawingInput<D> {
  readonly text: string | null;
  readonly scheme: SourceScheme;
  readonly kept: Drawn<SourceDrawing<D>> | null;
  readonly failed: Drawn<SourceDrawing<D>> | null;
  readonly atOnce: D | undefined;
}

interface SourceDrawingState<D> {
  readonly failed: Drawn<SourceDrawing<D>> | null;
  readonly visible: SourceDrawing<D> | null;
  readonly drawText: string | null;
}

const DRAWING: SourceDrawing<never> = { state: 'drawing' };

export function sourceDrawingState<D>({
  text,
  scheme,
  kept,
  failed,
  atOnce,
}: SourceDrawingInput<D>): SourceDrawingState<D> {
  if (text === null) return { failed: null, visible: null, drawText: null };
  if (atOnce !== undefined) {
    return { failed, visible: { state: 'drawn', drawn: atOnce }, drawText: null };
  }
  const keptNow = drawnFrom(kept, text, scheme);
  if (keptNow !== null) return { failed, visible: keptNow, drawText: null };
  return { failed, visible: drawnFrom(failed, text, scheme) ?? DRAWING, drawText: text };
}
