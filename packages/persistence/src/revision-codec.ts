/**
 * A non-negative decimal with no leading zeros, bounded at 19 digits — the
 * width of {@link REVISION_CEILING} — so a hostile peer cannot hand `BigInt` an
 * arbitrarily long digit string to parse. Range is `REVISION_CEILING`'s
 * business, not this pattern's; this is only a bound on the work parsing will
 * do, which is why the `Retry-After` header in `packages/http/src/backend.ts`
 * shares it despite being a different protocol concern.
 */
export const CANONICAL_DECIMAL = /^(0|[1-9]\d{0,18})$/;

/**
 * The ceiling every Revision is bound to: 2^63−1 (`CONTEXT.md`'s Revision
 * entry). The Rust host's stores hold the same one.
 */
export const REVISION_CEILING = 9_223_372_036_854_775_807n;
