import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLead } from '../functions/_lib/leadCapture.js';

function memoryDb() {
  const leads = [];
  return {
    leads,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes('idem_key=?') && sql.startsWith('SELECT')) return leads.find((l) => l.idem === args[0]) || null;
              if (sql.includes('COALESCE(message')) return leads.find((l) => l.email === args[0] && l.source === args[1] && (l.message || '') === args[2]) || null;
              if (sql.startsWith('INSERT')) {
                const idem = args[11];
                if (idem && leads.some((l) => l.idem === idem)) throw new Error('UNIQUE constraint failed: leads.idem_key');
                const row = { id: leads.length + 1, email: args[1], source: args[3], message: args[6] || '', idem };
                leads.push(row);
                return { id: row.id };
              }
              return null;
            },
          };
        },
      };
    },
  };
}

const brief = { name: 'Ada Lovelace', email: 'ada@example.com', build_type: 'Business website', budget_range: '$1,500–3,000', message: 'A booking site for a clinic with five pages.' };

test('a double submit creates one lead', async () => {
  const db = memoryDb();
  const env = { DB: db };
  const key = 'abcdef1234567890';
  const a = await createLead(env, { ...brief, idem_key: key });
  const b = await createLead(env, { ...brief, idem_key: key });
  assert.equal(a.duplicate, false);
  assert.equal(b.duplicate, true);
  assert.equal(a.id, b.id);
  assert.equal(db.leads.length, 1);
});

test('the same brief without a key still collapses inside the retry window', async () => {
  const db = memoryDb();
  const env = { DB: db };
  const a = await createLead(env, brief);
  const b = await createLead(env, brief);
  assert.equal(b.duplicate, true);
  assert.equal(db.leads.length, 1);
  assert.equal(a.id, b.id);
});

test('a bad name never inserts', async () => {
  const db = memoryDb();
  const made = await createLead({ DB: db }, { ...brief, name: 'sdsd' });
  assert.equal(made.status, 400);
  assert.equal(db.leads.length, 0);
  const again = await createLead({ DB: db }, { ...brief, name: 'aaaa', email: '' });
  assert.equal(again.status, 400);
  assert.equal(db.leads.length, 0);
});
