import { SQL } from 'bun';
import { schemaFiles } from './sql';
import { databaseUrl, loadInfraEnv, sharedPorts } from './infra';
import { isTransientConnectionError, retry } from './retry';
import { deriveIdentity, readGitPaths } from './worktree';

const infra = loadInfraEnv();
const dbName =
  process.env['DB_NAME'] ??
  deriveIdentity(readGitPaths(), undefined, sharedPorts(infra)).dbName;
const url = databaseUrl(infra, dbName);
const files = schemaFiles(process.cwd());

// Runs on every new database and on `dev:seed`: statements go in one transaction and must be idempotent.
await retry(
  async () => {
    const sql = new SQL(url);
    try {
      await sql.begin(async (tx) => {
        for (const file of files) await tx.file(file);
      });
    } finally {
      await sql.close();
    }
  },
  {
    attempts: 5,
    baseMs: 500,
    maxMs: 4000,
    shouldRetry: isTransientConnectionError,
  },
);
console.log(`seed: applied ${String(files.length)} schema files to ${dbName}`);
