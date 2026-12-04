import 'dotenv/config';
import Database from 'better-sqlite3';
import { rmSync } from 'fs';
import { buildSchemaSql } from './schema-sql';

(async () => {
  const file = (process.env.DATABASE_URL ?? 'file:./dev.db').replace(/^file:/, '');
  rmSync(file, { force: true });
  const db = new Database(file);
  db.exec(await buildSchemaSql());
  db.close();
  console.log(`Database created at ${file}`);
})();
