//! Tests of how a data source is spelled, keyed, compared and shown.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use std::collections::hash_map::DefaultHasher;

use super::*;

fn postgres(url: &str, password: &str) -> DataSource {
    DataSource::Postgres(PostgresDatabase::from_form(url, password).unwrap())
}

fn hash_of(source: &DataSource) -> u64 {
    let mut hasher = DefaultHasher::new();
    source.hash(&mut hasher);
    hasher.finish()
}

mod given_a_folder {
    use super::*;

    #[test]
    fn is_spelled_and_keyed_by_its_path_alone() {
        let folder = DataSource::Folder(PathBuf::from("/spaces/rust"));
        assert_eq!(folder.spelling(), PathBuf::from("/spaces/rust"));
        // `printf '/spaces/rust' | shasum -a 256 | cut -c1-32`
        assert_eq!(
            folder.key().as_str(),
            "b9cf8013ab0bb83fffb617cada9319eb",
            "a folder's origin is keyed by its path, with no prefix"
        );
    }

    #[test]
    fn is_named_by_its_path_and_titled_by_its_name() {
        let folder = DataSource::Folder(PathBuf::from("/spaces/rust"));
        assert_eq!(folder.named(), "/spaces/rust");
        assert_eq!(folder.untitled(), "rust");
    }

    #[test]
    fn two_spellings_of_one_directory_are_one_data_source() {
        let temporary = tempfile::tempdir().unwrap();
        let directory = temporary.path().join("rust");
        std::fs::create_dir(&directory).unwrap();
        let roundabout = temporary.path().join("rust").join("..").join("rust");

        let first = DataSource::folder(&directory);
        let second = DataSource::folder(&roundabout);

        assert_eq!(first, second, "both resolve to one canonical directory");
        assert_eq!(first.spelling(), std::fs::canonicalize(&directory).unwrap());
    }

    #[test]
    fn an_absolute_path_that_does_not_resolve_is_kept_as_given() {
        let missing = Path::new("/no/such/space/here");
        assert_eq!(DataSource::folder(missing).spelling(), missing);
    }

    #[test]
    fn a_relative_path_that_does_not_resolve_never_shares_a_sqlite_files_key() {
        let missing = DataSource::folder(Path::new("sqlite:/spaces/cube.db"));
        let file = DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"));
        assert!(
            missing.spelling().is_absolute(),
            "{missing:?} is made absolute, so it cannot begin with a database prefix"
        );
        assert_ne!(
            missing, file,
            "a missing folder is not the open SQLite file"
        );
    }

    #[test]
    fn is_another_data_source_than_a_sqlite_file_at_the_same_path() {
        let folder = DataSource::Folder(PathBuf::from("/spaces/cube.db"));
        let file = DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"));
        assert_ne!(folder, file, "a folder and a file at one path are two");
        assert_ne!(folder.key(), file.key());
    }
}

mod given_a_sqlite_file {
    use super::*;

    #[test]
    fn is_spelled_sqlite_and_its_path() {
        let file = DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"));
        assert_eq!(file.spelling(), PathBuf::from("sqlite:/spaces/cube.db"));
    }

    #[test]
    fn is_keyed_by_the_sha256_of_sqlite_and_its_path() {
        // `printf 'sqlite:/spaces/cube.db' | shasum -a 256 | cut -c1-32`
        assert_eq!(
            DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"))
                .key()
                .as_str(),
            "ec4beb130912c37a76a29117db6ec000",
            "the key is the hash of `sqlite:` and the file's canonical path"
        );
    }

    #[test]
    fn gets_another_origin_than_a_folder_at_the_same_path() {
        assert_ne!(
            DataSource::SqliteFile(PathBuf::from("/spaces/cube.db")).key(),
            AggregateKey::of(Path::new("/spaces/cube.db")),
            "a file and a folder at one path keep their `localStorage` apart"
        );
    }

    #[test]
    fn two_spellings_of_one_file_are_one_data_source() {
        let temporary = tempfile::tempdir().unwrap();
        let file = temporary.path().join("cube.db");
        std::fs::write(&file, b"").unwrap();
        let roundabout = temporary.path().join(".").join("cube.db");

        let first = DataSource::sqlite_file(&file);

        assert_eq!(first, DataSource::sqlite_file(&roundabout));
        assert_eq!(
            first.spelling(),
            PathBuf::from(format!(
                "sqlite:{}",
                std::fs::canonicalize(&file).unwrap().display()
            )),
            "a file is spelled by its canonical path"
        );
    }

    #[test]
    fn a_path_that_does_not_resolve_is_kept_as_given() {
        let missing = Path::new("/no/such/cube.db");
        assert_eq!(
            DataSource::sqlite_file(missing).spelling(),
            PathBuf::from("sqlite:/no/such/cube.db")
        );
    }

    #[test]
    fn is_named_as_a_sqlite_file_by_its_path_and_titled_by_its_name() {
        let file = DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"));
        assert_eq!(file.named(), "the SQLite file /spaces/cube.db");
        assert_eq!(file.untitled(), "cube.db");
    }
}

mod given_a_sentence {
    use super::*;

    #[test]
    fn begins_with_what_a_data_source_is_named_in_upper_case() {
        assert_eq!(
            capitalized("the SQLite file /spaces/cube.db"),
            "The SQLite file /spaces/cube.db"
        );
        assert_eq!(capitalized(""), "");
    }
}

mod given_a_postgresql_database {
    use super::*;

    #[test]
    fn is_spelled_postgres_and_its_identity_with_no_password() {
        let database = postgres("postgres://cube:secret@DB.Example.com/cube", "");
        assert_eq!(
            database.spelling(),
            PathBuf::from("postgres:cube@db.example.com:5432/cube")
        );
    }

    #[test]
    fn is_keyed_by_the_sha256_of_postgres_and_its_identity() {
        let database = postgres("postgres://cube:secret@DB.Example.com/cube", "");
        // `printf 'postgres:cube@db.example.com:5432/cube' | shasum -a 256 | cut -c1-32`
        assert_eq!(database.key().as_str(), "6700a118f15446effd96ab87a4bdccac");
    }

    #[test]
    fn shows_no_password_in_its_spelling_debug_or_name() {
        let database = postgres(
            "postgres://cube:urlsecret@db.example.com/cube?password=paramsecret",
            "formsecret",
        );
        let shown = [
            database.spelling().display().to_string(),
            format!("{database:?}"),
            database.named(),
            database.untitled(),
        ];
        for text in shown {
            for secret in ["urlsecret", "paramsecret", "formsecret"] {
                assert!(!text.contains(secret), "{text} shows {secret}");
            }
        }
    }

    #[test]
    fn is_one_data_source_whatever_password_reached_it() {
        let first = postgres("postgres://cube@db.example.com/cube", "one");
        let second = postgres("postgres://cube@db.example.com/cube", "two");
        assert_eq!(first, second, "a password is no part of a data source");
        assert_eq!(hash_of(&first), hash_of(&second), "equal values hash equal");
    }

    #[test]
    fn is_named_by_its_url_and_titled_by_its_database_name() {
        let database = postgres("postgres://cube@db.example.com:5433/cube", "");
        assert_eq!(
            database.named(),
            "the PostgreSQL database postgres://cube@db.example.com:5433/cube"
        );
        assert_eq!(database.untitled(), "cube");
    }
}
