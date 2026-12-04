// Builds SQLite DDL from prisma/schema.prisma (pure WASM, no engine download).
// Used by `npm run db:init` and by the tests. On a normal machine `prisma db push` does the same job.
import { readFileSync } from 'fs';
import { join } from 'path';
import { getDMMF } from '@prisma/get-dmmf';

const SQL_TYPES: Record<string, string> = {
  String: 'TEXT', Int: 'INTEGER', Boolean: 'BOOLEAN', DateTime: 'DATETIME', Json: 'JSONB', Float: 'REAL',
};

export async function buildSchemaSql(): Promise<string> {
  const datamodel = readFileSync(join(__dirname, '../prisma/schema.prisma'), 'utf8');
  const res: any = await getDMMF({ datamodel });
  if (res.error) throw new Error(JSON.stringify(res.error));
  const dmmf = res.data ?? res;
  const out: string[] = [];
  for (const m of dmmf.datamodel.models) {
    const cols: string[] = [];
    const scalars = m.fields.filter((f: any) => f.kind === 'scalar');
    const pk = m.primaryKey?.fields ?? scalars.filter((f: any) => f.isId).map((f: any) => f.name);
    for (const f of scalars) {
      const single = pk.length === 1 && pk[0] === f.name;
      cols.push(`"${f.name}" ${SQL_TYPES[f.type]}${f.isRequired ? ' NOT NULL' : ''}${single ? ' PRIMARY KEY' : ''}`);
    }
    if (pk.length > 1) cols.push(`PRIMARY KEY (${pk.map((p: any) => `"${p}"`).join(', ')})`);
    for (const f of m.fields.filter((x: any) => x.kind === 'object' && x.relationFromFields?.length)) {
      const onDelete = f.relationOnDelete === 'Cascade' ? 'CASCADE' : 'RESTRICT';
      cols.push(`FOREIGN KEY ("${f.relationFromFields![0]}") REFERENCES "${f.type}"("${f.relationToFields![0]}") ON DELETE ${onDelete}`);
    }
    out.push(`CREATE TABLE "${m.name}" (\n  ${cols.join(',\n  ')}\n);`);
    for (const f of scalars.filter((x: any) => x.isUnique && !x.isId)) {
      out.push(`CREATE UNIQUE INDEX "${m.name}_${f.name}_key" ON "${m.name}"("${f.name}");`);
    }
  }
  return out.join('\n');
}
