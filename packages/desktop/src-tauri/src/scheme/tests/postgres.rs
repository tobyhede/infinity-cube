//! The scheme handler over the PostgreSQL repository (ADR 0181): a Space
//! window on a PostgreSQL database, served by the application
//! [`open_postgres`] composes, on a fresh migrated database of the test's own
//! seeded with the tracked fixture through the lifecycle doors. Through it,
//! the HTTP conformance cases `crates/http-conformance` writes once,
//! generated here by its `cases!`; and what opening a database does when it
//! is not one the shell can serve.
//!
//! Every test needing a server is `#[ignore]`d, as every PostgreSQL test of
//! `crates/host` is, and runs in CI's `rust` job against the server
//! `INFINITY_CUBE_POSTGRES_TEST_URL` names; run that way with the variable
//! unset, it panics rather than passing having tested nothing.

use host::{
    BuiltApplicationDirectory, PostgresSpaceRepository, Shell, TokioFilesystem, import_directory,
};
use http_conformance::Counted;

use super::*;
use crate::data_source::DataSource;
use crate::database::{DatabaseNotOpened, PostgresDatabase};
use crate::server::{Held, close, first_address, open_postgres};
use crate::test_support::FreshPostgres;

/// A Space window on a PostgreSQL database, served through the scheme.
struct Postgres {
    open_aggregates: OpenAggregates,
    address: AggregateAddress,
    held: Held,
    database: FreshPostgres,
    _temporary: TempDir,
}

/// `database` as the Start window's form names it.
/// What [`open_postgres`] serves over `database`.
async fn served(
    database: &PostgresDatabase,
    shell: Shell<BuiltApplicationDirectory>,
) -> Result<(AggregateApplication, Held), String> {
    open_postgres(&DataSource::Postgres(database.clone()), database, shell)
        .await
        .map_err(|error| error.to_string())
}

fn named(database: &FreshPostgres) -> PostgresDatabase {
    PostgresDatabase::from_form(database.url.as_str(), "").unwrap()
}

impl http_conformance::Adapter for Postgres {
    async fn open() -> Self {
        let database = FreshPostgres::new(true).await;
        let opened = named(&database);
        let seeding = PostgresSpaceRepository::open(opened.connect_url()).unwrap();
        import_directory(
            &seeding,
            &TokioFilesystem,
            &http_conformance::fixture(),
            &Counted::default(),
        )
        .await
        .unwrap();
        seeding.close().await;
        let temporary = tempfile::tempdir().unwrap();
        let shell = built_shell(&stand_in_build(&temporary)).unwrap();
        let (application, held) = served(&opened, shell).await.unwrap();
        let address = AggregateAddress::new(
            DataSource::Postgres(opened).key(),
            SchemeStyle::HostPerAggregate,
        );
        let open_aggregates = OpenAggregates::new(SchemeStyle::HostPerAggregate);
        open_aggregates.open(address.clone(), application, WINDOW);
        Self {
            open_aggregates,
            address,
            held,
            database,
            _temporary: temporary,
        }
    }

    /// As WebKitGTK sends a page's request to its own origin under a custom
    /// scheme: at the Space's origin, naming the page as its `Referer`.
    async fn send(&self, request: Request<Bytes>) -> Response<Bytes> {
        let (mut parts, body) = request.into_parts();
        let origin = self.address.origin();
        parts.uri = format!("{origin}{}", parts.uri).parse().unwrap();
        let _added = parts.headers.append(
            REFERER,
            HeaderValue::from_str(&format!("{origin}{META_ADDRESS}")).unwrap(),
        );
        self.open_aggregates
            .answer(WINDOW, Request::from_parts(parts, body.to_vec()))
            .await
            .map(Bytes::from)
    }

    fn own_origin(&self) -> String {
        self.address.origin()
    }

    fn own_address(&self) -> Vec<(&'static str, String)> {
        Vec::new()
    }

    /// `jsonb` holds an object's keys shorter first, then by their bytes.
    fn stored_key_order(mut written: Vec<String>) -> Vec<String> {
        written.sort_by(|left, right| left.len().cmp(&right.len()).then(left.cmp(right)));
        written
    }

    async fn close(self) {
        let _closed = close(&self.open_aggregates, self.address.key(), self.held).await;
        self.database.drop_database().await;
    }
}

http_conformance::cases!(Postgres, #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]);

mod given_a_postgresql_database_to_open {
    use super::*;

    #[tokio::test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    async fn establishes_the_meta_space_of_a_migrated_database_holding_none_and_opens_at_it() {
        let database = FreshPostgres::new(true).await;
        let temporary = tempfile::tempdir().unwrap();
        let shell = built_shell(&stand_in_build(&temporary)).unwrap();
        let (application, held) = served(&named(&database), shell)
            .await
            .expect("a migrated database opens");
        let first = first_address(&application).await;
        assert!(
            first.starts_with("/spaces/"),
            "the window opens at the Meta Space established from Default Content, not {first}"
        );
        assert_eq!(held.stop().await, None, "a database has no last write");
        database.drop_database().await;
    }

    /// As Recent and a launch name it: by its URL with no password. The
    /// server CI starts takes a password over TCP, and CI sets neither
    /// `PGPASSWORD` nor a password file, so the connection has none.
    #[tokio::test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    async fn refuses_a_database_named_without_the_password_it_needs_as_needing_one() {
        let database = FreshPostgres::new(true).await;
        let password = database
            .url
            .password()
            .expect("the test server's URL holds its password")
            .to_owned();
        let mut kept = database.url.clone();
        kept.set_password(None).unwrap();
        let temporary = tempfile::tempdir().unwrap();
        let shell = built_shell(&stand_in_build(&temporary)).unwrap();
        let refused = open_postgres(
            &DataSource::Postgres(PostgresDatabase::from_form(kept.as_str(), "").unwrap()),
            &PostgresDatabase::from_form(kept.as_str(), "").unwrap(),
            shell,
        )
        .await
        .expect_err("a database that needs a password is not served without one");
        assert!(
            matches!(refused, DatabaseNotOpened::NeedsPassword(_)),
            "the refusal says it needs a password: {refused:?}"
        );
        assert!(
            !refused.to_string().contains(&password),
            "and names no password: {refused}"
        );
        database.drop_database().await;
    }

    #[tokio::test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    async fn refuses_a_database_that_has_not_been_migrated_naming_the_migration() {
        let database = FreshPostgres::new(false).await;
        let temporary = tempfile::tempdir().unwrap();
        let shell = built_shell(&stand_in_build(&temporary)).unwrap();
        let refused = served(&named(&database), shell)
            .await
            .expect_err("an unmigrated database is not served");
        assert!(
            refused.contains("infinity-cube migrate --store postgres,"),
            "the refusal names what to run: {refused}"
        );
        if let Some(password) = database.url.password() {
            assert!(
                !refused.contains(password),
                "the refusal names the database without its password: {refused}"
            );
        }
        database.drop_database().await;
    }

    #[tokio::test]
    async fn refuses_a_database_that_does_not_answer_naming_it_without_its_password() {
        let temporary = tempfile::tempdir().unwrap();
        let shell = built_shell(&stand_in_build(&temporary)).unwrap();
        let database =
            PostgresDatabase::from_form("postgres://cube@127.0.0.1:1/cube", "hunter2").unwrap();
        let refused = served(&database, shell)
            .await
            .expect_err("a database that does not answer is not served");
        assert!(
            refused.contains("postgres://cube@127.0.0.1:1/cube"),
            "the refusal names the database by its kept URL: {refused}"
        );
        assert!(
            !refused.contains("hunter2") && !refused.contains("migrate"),
            "no password, and no migration for a database that did not answer: {refused}"
        );
    }
}
