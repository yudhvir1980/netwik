/* Writing to ServiceNow. Separate module, on purpose.

   The read client cannot write at all. Everything that changes a record goes
   through here, so "the agent changed something" can never be the accident of
   a wrong verb in a read path.

   The only records this module can create or change are rows in the seven
   flow tables defined in lib/vuln-schema.js. The CMDB, the users, the groups
   and the change records are out of reach: the instance itself is built and
   kept by the separate loader project, never by the website. */

import { apiRequest } from './servicenow.js';
import { TABLE_NAMES } from './vuln-schema.js';

export class WriteRefused extends Error {}

/* The guard is the table list. Only tables defined in lib/vuln-schema.js can
   be written, and that list is fixed in code rather than taken from a caller. */
function assertFlowTable(table) {
  if (TABLE_NAMES.indexOf(table) === -1) {
    throw new WriteRefused(
      'Not one of the flow tables: ' + table + '. Record creation is limited '
      + 'to the tables this project defines.'
    );
  }
}

export function nowStamp() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

export async function createFlowRecord(table, fields) {
  assertFlowTable(table);
  try {
    const body = await apiRequest('POST', '/api/now/table/' + encodeURIComponent(table), {
      params: { sysparm_fields: 'sys_id', sysparm_exclude_reference_link: 'true' },
      body: fields,
      timeoutMs: 10000
    });
    const row = body && body.result;
    return { ok: true, sys_id: row && row.sys_id };
  } catch (error) {
    return { ok: false, error: error && error.message ? error.message : 'unknown' };
  }
}

export async function updateFlowRecord(table, sysId, fields) {
  assertFlowTable(table);
  if (!sysId) return { ok: false, error: 'No sys_id.' };
  try {
    await apiRequest('PATCH', '/api/now/table/' + encodeURIComponent(table)
      + '/' + encodeURIComponent(sysId), {
      params: { sysparm_fields: 'sys_id' },
      body: fields,
      timeoutMs: 10000
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error && error.message ? error.message : 'unknown' };
  }
}

/* Creates many rows with bounded concurrency. Returns a tally plus the ids,
   because the caller needs them to link stages and items together. */
export async function createFlowRecords(table, rows, concurrency) {
  assertFlowTable(table);
  const limit = Math.max(1, Math.min(concurrency || 5, 8));
  const result = { attempted: rows.length, created: 0, failed: 0, ids: [], errors: [] };
  let next = 0;
  async function lane() {
    while (true) {
      const i = next++;
      if (i >= rows.length) return;
      const outcome = await createFlowRecord(table, rows[i]);
      if (outcome.ok) { result.created++; result.ids.push(outcome.sys_id); }
      else {
        result.failed++;
        if (result.errors.length < 5) result.errors.push(outcome.error);
      }
    }
  }
  const lanes = [];
  for (let i = 0; i < Math.min(limit, rows.length); i++) lanes.push(lane());
  await Promise.all(lanes);
  return result;
}
