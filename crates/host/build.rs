//! Has Cargo rebuild `host` when a file under `migrations-sql/` changes,
//! which `src/sql/migrations.rs` embeds with `sqlx::migrate!`: the macro
//! cannot have Cargo watch a directory on stable Rust.

fn main() {
    println!("cargo::rerun-if-changed=../../migrations-sql");
}
