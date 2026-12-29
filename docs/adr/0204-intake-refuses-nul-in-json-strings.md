# Intake refuses NUL in JSON strings

Status: accepted
Date: 2026-12-28
Related: 0160, 0177

## Decision

Both runtimes refuse U+0000 in a JSON key or string value at any depth before writing to any store. An escape `\u0000` decodes to NUL. An escaped backslash followed by the letters and digits `u0000` is ordinary text and survives Export.

Use the refusal paths from [ADR 0160](0160-json-text-holds-no-lone-surrogate-in-either-runtime.md). A file gets `invalid-json` at its relative path. A commit body gets HTTP 400 `invalid-request` with “Malformed JSON in request body”. A snapshot supplied directly in memory gets `invalid-shape` at the affected file and field.

## Why

Escaped NUL is valid JSON. PostgreSQL cannot represent it in `jsonb`. As [ADR 0177](0177-the-rust-postgresql-store-mirrors-the-typescript-lock-protocol.md) records, a write then fails with SQLSTATE `22P05` and the browser retries an HTTP 500 indefinitely. Refusing it at intake gives every store the same answer and resolves [#624](https://github.com/tobyhede/infinity-cube/issues/624).

Removing or replacing the character silently changes authored content and can collapse distinct keys. A reversible encoding would require a separate storage format for strings and keys. We accept the compatibility cost of refusal. Existing files and SQLite snapshots containing NUL need correction before they can load. Intake never rewrites them.
