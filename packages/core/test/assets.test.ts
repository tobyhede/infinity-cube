import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  assetRef,
  assetRefHash,
  assetRefSchema,
  EMPTY_ASSET_HASH,
  EMPTY_ASSET_REF,
  isAssetHash,
  isAssetRef,
} from '../src/assets';
import {
  assetRefSchema as pluginAssetRefSchema,
  isAssetRef as isPluginAssetRef,
} from '@project/resource-api/domain';

const A = `/assets/${'A'.repeat(43)}` as const;

describe('an asset reference', () => {
  it('is the same reference to a plugin as to the host', () => {
    const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const candidate = fc.oneof(
      fc
        .array(fc.constantFrom(...BASE64URL.split('')), { minLength: 41, maxLength: 45 })
        .map((chars) => `/assets/${chars.join('')}`),
      fc.string().map((tail) => `/assets/${tail}`),
      fc.string(),
    );
    fc.assert(
      fc.property(candidate, (value) => {
        expect(isPluginAssetRef(value)).toBe(isAssetRef(value));
        expect(pluginAssetRefSchema.safeParse(value).success).toBe(
          assetRefSchema.safeParse(value).success,
        );
      }),
      { numRuns: 2000 },
    );
    expect(isPluginAssetRef(`/assets/${'A'.repeat(42)}B`)).toBe(false);
  });

  it('is /assets/ and a canonical hash, as a whole string', () => {
    expect(isAssetRef(A)).toBe(true);
    expect(isAssetRef(EMPTY_ASSET_REF)).toBe(true);
    for (const value of [
      '/assets/',
      '/assets',
      `${A}.png`,
      `${A}/`,
      ` ${A}`,
      `see ${A}`,
      `https://example.com${A}`,
      `/assets/${'A'.repeat(42)}B`,
      '/assets/index-Bq3xY1aZ.js',
      `/images/${'A'.repeat(43)}`,
      42,
      null,
    ]) {
      expect(isAssetRef(value)).toBe(false);
    }
  });

  it('parses through the schema a plugin and the host share', () => {
    expect(assetRefSchema.parse(A)).toBe(A);
    expect(assetRefSchema.safeParse(`${A}.png`).success).toBe(false);
  });

  it('round-trips its hash', () => {
    expect(assetRefHash(assetRef(EMPTY_ASSET_HASH))).toBe(EMPTY_ASSET_HASH);
    expect(isAssetHash(EMPTY_ASSET_HASH)).toBe(true);
  });
});
