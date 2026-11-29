//! A database of its own on the PostgreSQL server
//! `INFINITY_CUBE_POSTGRES_TEST_URL` names, whose role may create databases,
//! for the tests that need one.

use sqlx::{Connection as _, PgConnection};

use super::{repository, runtime};

/// The variable naming the test server.
pub const SERVER: &str = "INFINITY_CUBE_POSTGRES_TEST_URL";

/// A database of its own on the test server, dropped when this is.
pub struct Database {
    pub name: String,
    server: url::Url,
    pub url: url::Url,
}

impl Database {
    /// A new, empty database: no table at all.
    pub fn unmigrated() -> Self {
        let server = url::Url::parse(
            std::env::var(SERVER)
                .unwrap_or_else(|_| panic!("{SERVER} must name a PostgreSQL server"))
                .trim(),
        )
        .unwrap();
        let name = format!(
            "cube_cli_{}_{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        // A `dbname` pair would name a database in place of the path, so the
        // test's own database is named by the path alone; `server` keeps it
        // for the administrative connections.
        let mut url = without_query(&server, &["dbname"]);
        url.set_path(&format!("/{name}"));
        let database = Self { name, server, url };
        database.administer(&format!("CREATE DATABASE {}", database.name));
        database
    }

    /// A new database migrated as `infinity-cube migrate --store postgres`
    /// leaves it, holding nothing.
    pub fn migrated() -> Self {
        let database = Self::unmigrated();
        runtime().block_on(async {
            let mut connection = PgConnection::connect(database.url.as_str()).await.unwrap();
            sqlx::migrate::Migrator::new(repository().join("migrations-sql/postgres"))
                .await
                .unwrap()
                .run(&mut connection)
                .await
                .unwrap();
            connection.close().await.unwrap();
        });
        database
    }

    /// Run `statement` on the server, outside this database.
    pub fn administer(&self, statement: &str) {
        execute_on(&self.server, statement);
    }

    /// Run `statement` in this database.
    pub fn execute(&self, statement: &str) {
        execute_on(&self.url, statement);
    }
}

impl Drop for Database {
    fn drop(&mut self) {
        let statement = format!("DROP DATABASE IF EXISTS {} WITH (FORCE)", self.name);
        let server = self.server.clone();
        let _ = std::thread::spawn(move || {
            runtime().block_on(async {
                if let Ok(mut connection) = PgConnection::connect(server.as_str()).await {
                    let _ = sqlx::raw_sql(sqlx::AssertSqlSafe(statement))
                        .execute(&mut connection)
                        .await;
                    let _ = connection.close().await;
                }
            });
        })
        .join();
    }
}

fn execute_on(on: &url::Url, statement: &str) {
    let statement = statement.to_owned();
    runtime().block_on(async {
        let mut connection = PgConnection::connect(on.as_str()).await.unwrap();
        sqlx::raw_sql(sqlx::AssertSqlSafe(statement))
            .execute(&mut connection)
            .await
            .unwrap();
        connection.close().await.unwrap();
    });
}

/// `url` without any query pair named in `names`.
pub fn without_query(url: &url::Url, names: &[&str]) -> url::Url {
    let mut kept = url.clone();
    let pairs: Vec<(String, String)> = url
        .query_pairs()
        .filter(|(key, _)| !names.contains(&key.as_ref()))
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect();
    if pairs.is_empty() {
        kept.set_query(None);
    } else {
        kept.query_pairs_mut().clear().extend_pairs(pairs);
    }
    kept
}
