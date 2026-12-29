import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

/**
 * Create a SQLite database for tests without requiring the sqlite3 CLI.
 * Prefers Node's node:sqlite, then python3, then sqlite3 if present.
 */
export function createSqliteDb(dbPath: string, sql: string): void {
  try {
    const require = createRequire(import.meta.url);
    const sqlite = require("node:sqlite") as {
      DatabaseSync: new (path: string) => {
        exec: (sql: string) => void;
        close: () => void;
      };
    };
    const conn = new sqlite.DatabaseSync(dbPath);
    try {
      conn.exec(sql);
    } finally {
      conn.close();
    }
    return;
  } catch {
    /* try the next backend */
  }

  const python = spawnSync(
    "python3",
    [
      "-c",
      "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.executescript(sys.argv[2]); c.close()",
      dbPath,
      sql,
    ],
    { encoding: "utf8" },
  );
  if (python.status === 0) return;

  const cli = spawnSync("sqlite3", [dbPath, sql], { encoding: "utf8" });
  if (cli.status === 0) return;

  throw new Error(
    `Could not create test SQLite database ${dbPath}. Need node:sqlite, python3, or the sqlite3 CLI.`,
  );
}
