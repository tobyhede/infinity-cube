//! Has Cargo rebuild this crate when a migration under `migrations-sql/sqlite/`
//! or `migrations-sql/postgres/` changes, which `src/lib.rs`
//! embeds with `sqlx::migrate!`: the macro cannot have Cargo watch a
//! directory on stable Rust. The README beside them rebuilds nothing.

fn main() {
    println!("cargo::rerun-if-changed=../../migrations-sql/sqlite");
    println!("cargo::rerun-if-changed=../../migrations-sql/postgres");
}
