# Init conformance case

What `init` writes to an empty directory when its ids are counted up from one: `00000000-0000-4000-8000-` and the count as twelve hex digits, minted in the order the new Space needs them (the Space, its Resource, its Map and that Map's Graph). Storage ST-11 makes Default Content one generator, which `infinity-cube init` and a database host's first start share, so this case holds its bytes.

- `expected/` is the directory `init` writes, compared byte for byte, every file and no other.
- `crates/host/tests/init.rs` runs `init_directory` against it.

A change to the new Space changes this directory and the generator in one change. The page's own generator, `packages/graph/src/new-space.ts`, makes the same new Space with other ids. `conformance/**` is `-text` in `.gitattributes` and ignored by Prettier, as the intake corpus is.
