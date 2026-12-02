//! Tests of what a Space window on a PostgreSQL database is keyed by, named
//! by and connected with (ADR 0181). A SQLite file's key and name are held
//! by the `data_source` tests.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use std::path::PathBuf;

use super::*;
use crate::address::AggregateKey;
use crate::data_source::DataSource;

fn postgres(url: &str) -> PostgresDatabase {
    PostgresDatabase::from_form(url, "").unwrap()
}

fn key_of(url: &str) -> AggregateKey {
    DataSource::Postgres(postgres(url)).key()
}

mod given_a_postgresql_url {
    use super::*;

    #[test]
    fn is_keyed_by_postgres_and_its_user_host_port_and_database() {
        // `printf 'postgres:cube@db.example.com:5432/cube' | shasum -a 256 | cut -c1-32`
        assert_eq!(
            key_of("postgres://cube:secret@DB.Example.com/cube").as_str(),
            "6700a118f15446effd96ab87a4bdccac",
            "the host in lower case, port 5432 where none is named, and no password"
        );
    }

    #[test]
    fn keeps_its_key_when_the_password_or_a_tls_setting_changes() {
        let first = key_of("postgres://cube:secret@db.example.com:5432/cube");
        for other in [
            "postgres://cube:changed@db.example.com:5432/cube",
            "postgres://cube@db.example.com:5432/cube?sslmode=require",
            "postgresql://cube@db.example.com/cube?application_name=desk",
        ] {
            assert_eq!(key_of(other), first, "{other} names the same database");
        }
        assert_eq!(
            DataSource::Postgres(
                PostgresDatabase::from_form("postgres://cube@db.example.com/cube", "pw").unwrap()
            )
            .key(),
            first,
            "a password given in the form is no part of the key"
        );
    }

    #[test]
    fn another_user_host_port_or_database_is_another_origin() {
        let first = key_of("postgres://cube@db.example.com:5432/cube");
        for other in [
            "postgres://other@db.example.com:5432/cube",
            "postgres://cube@db2.example.com:5432/cube",
            "postgres://cube@db.example.com:5433/cube",
            "postgres://cube@db.example.com:5432/other",
        ] {
            assert_ne!(key_of(other), first, "{other} is another database");
        }
    }

    #[test]
    fn spells_its_identity_so_that_no_two_identities_share_a_key() {
        assert_ne!(
            key_of("postgres://a%40b@db.example.com/c"),
            key_of("postgres://a@b%40db.example.com/c"),
            "a user holding `@` is not read as part of the host"
        );
    }

    #[test]
    fn spells_each_part_of_its_identity_as_a_form_value() {
        // The user `ann lee` and the database `my@db.v_2~x`, as the
        // connection decodes them; the host in lower case.
        assert_eq!(
            DataSource::Postgres(postgres(
                "postgres://ann%20lee@DB-1.Example.com:5433/my%40db.v_2~x"
            ))
            .spelling(),
            PathBuf::from("postgres:ann+lee@db-1.example.com:5433/my%40db.v_2%7Ex"),
            "a space is `+`, `@` and `~` are percent-encoded, and `-`, `.` and `_` are kept"
        );
    }

    #[test]
    fn is_kept_and_named_without_its_password() {
        let database = postgres(
            "postgres://cube:secret@db.example.com:5433/cube?sslmode=require&password=other",
        );
        assert_eq!(
            database.kept_url(),
            "postgres://cube@db.example.com:5433/cube?sslmode=require",
            "the user-info password and every `password` parameter are dropped"
        );
        let named = DataSource::Postgres(database).named();
        assert_eq!(
            named,
            "the PostgreSQL database postgres://cube@db.example.com:5433/cube?sslmode=require"
        );
    }

    #[test]
    fn connects_with_the_password_the_form_gave_and_never_shows_it() {
        let database =
            PostgresDatabase::from_form("postgres://cube@db.example.com/cube?password=old", "p@ss")
                .unwrap();
        let connect = url::Url::parse(database.connect_url().as_str()).unwrap();
        assert_eq!(
            connect.password(),
            Some("p%40ss"),
            "the form's password is the one connected with"
        );
        assert!(
            connect.query_pairs().all(|(name, _)| name != "password"),
            "the form's password wins over one in the URL"
        );
        let shown = format!("{database:?} {}", database.kept_url());
        assert!(
            !shown.contains("p@ss") && !shown.contains("p%40ss") && !shown.contains("old"),
            "no password is shown: {shown}"
        );
    }

    mod given_an_sslpassword_parameter {
        use super::*;

        const URL: &str = "postgres://cube:secret@db.example.com:5433/cube?sslmode=verify-full&sslpassword=keypass&password=other&application_name=desk";

        #[test]
        fn is_kept_and_named_without_it_and_with_every_other_parameter() {
            let database = postgres(URL);
            assert_eq!(
                database.kept_url(),
                "postgres://cube@db.example.com:5433/cube?sslmode=verify-full&application_name=desk",
                "`sslpassword`, the client key's passphrase, is dropped beside the password"
            );
            let named = DataSource::Postgres(database).named();
            assert!(
                !named.contains("keypass"),
                "no passphrase is named: {named}"
            );
        }

        #[test]
        fn is_not_connected_with_so_no_driver_warning_can_print_it() {
            for password in ["", "pw"] {
                let database = PostgresDatabase::from_form(URL, password).unwrap();
                let connect = url::Url::parse(database.connect_url().as_str()).unwrap();
                assert!(
                    connect.query_pairs().all(|(name, _)| name != "sslpassword"),
                    "the URL connected with holds no `sslpassword`: {connect}"
                );
                assert!(
                    connect
                        .query_pairs()
                        .any(|(name, value)| name == "sslmode" && value == "verify-full"),
                    "the URL connected with keeps `sslmode`: {connect}"
                );
            }
        }
    }

    #[test]
    fn is_titled_by_its_database_name() {
        assert_eq!(
            DataSource::Postgres(postgres("postgres://cube@db.example.com/slides")).untitled(),
            "slides"
        );
    }

    #[test]
    fn refuses_a_blank_url_or_one_that_is_not_postgresql_without_echoing_it() {
        assert_eq!(
            PostgresDatabase::from_form("  ", "").unwrap_err(),
            NotConnected::Blank
        );
        for url in [
            "mysql://cube:secret@db.example.com/cube",
            "postgres://cube:secret@db.example.com:notaport/cube",
        ] {
            let refused = PostgresDatabase::from_form(url, "")
                .unwrap_err()
                .to_string();
            assert!(
                !refused.contains("secret"),
                "{url} is refused without its password: {refused}"
            );
        }
    }
}
