const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseGuardedSql(sql) {
  const safe = [];
  const alters = [];
  for (const raw of String(sql).split(';')) {
    const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;
    for (const line of lines) {
      if (!line.startsWith('--')) continue;
      const comment = line.replace(/^--\s?/, '');
      const match = comment.match(/^ALTER TABLE\s+(\w+)\s+ADD COLUMN\s+(\w+)\s+(.+)$/i);
      if (!match || !IDENT.test(match[1]) || !IDENT.test(match[2])) continue;
      alters.push({ table: match[1], column: match[2], sql: `ALTER TABLE ${match[1]} ADD COLUMN ${match[2]} ${match[3].replace(/;+\s*$/, '')}` });
    }
    const code = lines.filter((line) => !line.startsWith('--')).join('\n').trim();
    if (code) safe.push(code);
  }
  return { safe, alters };
}

function columnNames(db, table) {
  return db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((row) => row.name);
}

export function applyGuardedSql(db, sql) {
  const { safe, alters } = parseGuardedSql(sql);
  for (const statement of safe) db.exec(statement);
  const added = [];
  for (const alter of alters) {
    if (columnNames(db, alter.table).includes(alter.column)) continue;
    db.exec(alter.sql);
    added.push(`${alter.table}.${alter.column}`);
  }
  return { statements: safe.length, added };
}
