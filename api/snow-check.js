/* Is the instance ready for the agents?

   One read-only check against what the loader project promises to build,
   as written down in docs/instance.md. It answers three questions:

     1. Is everything there, in roughly the volume expected?
     2. Are the custom fields the agents query actually defined? ServiceNow
        ignores an unknown field in a query and matches every row, so a missing
        field would not fail, it would quietly return the wrong answer.
     3. Is the data the matcher relies on in place: a software version on every
        device, and internet facing set only on edges and firewalls?

   4. Does every site hold what its design says? Access points and switches
      are counted per site and compared with the loader's design for that
      kind of site, and device names and serial numbers are checked for
      duplicates, so a site loaded twice shows up rather than inflating
      every number the public pages quote.

   Expected counts are targets, not assertions. Within half to double is fine;
   zero, or missing, is the signal worth seeing. A count with no expected
   value is the whole table, including the developer instance's own samples,
   and is shown for information only.

   Reads only. Costs nothing. Needs a session. */

import { requireSession, unauthorised } from '../lib/auth.js';
import { sendJson, methodOf } from '../lib/http.js';
import {
  countRecords, groupCounts, getRecords, probeTable, probeField, mapLimited, instanceHost, configProblem,
  ServiceNowError, ConfigError
} from '../lib/servicenow.js';
import { findCustomer } from '../lib/matcher.js';
import { TABLE_NAMES } from '../lib/vuln-schema.js';

/* [group, label, table, query or null, expected]. A query beginning with
   "CUSTOMER" is scoped to the customer company. */
const COUNTS = [
  ['Foundation', 'Locations', 'cmn_location', 'nameSTARTSWITHVLS ', 127],
  ['Foundation', 'People', 'sys_user', 'user_nameSTARTSWITHvls.^ORuser_nameSTARTSWITHnetwik.', 847],
  ['Foundation', 'Groups', 'sys_user_group', 'nameSTARTSWITHVLS-^ORnameSTARTSWITHNetwik-^ORnameSTARTSWITHVendor-^ORnameSTARTSWITHCAB-', 34],

  ['Estate', 'Network devices', 'cmdb_ci_netgear', 'CUSTOMER', 3856],
  ['Estate', 'Access points', 'cmdb_ci_wap_network', 'CUSTOMER', 3290],
  ['Estate', 'Switches', 'cmdb_ci_ip_switch', 'CUSTOMER', 426],
  ['Estate', 'SD-WAN edges', 'cmdb_ci_ip_router', 'CUSTOMER', 53],
  ['Estate', 'Firewalls', 'cmdb_ci_ip_firewall', 'CUSTOMER', 42],
  ['Estate', 'Wireless controllers', 'cmdb_ci_netgear', 'CUSTOMER^nameLIKEWLC', 36],
  ['Estate', 'WAN circuits', 'u_cmdb_ci_circuit', null, 68],
  ['Estate', 'Hardware models', 'cmdb_hardware_product_model', 'u_device_familyISNOTEMPTY', 23],
  ['Estate', 'Relationships', 'cmdb_rel_ci', null, 7300],

  ['Services', 'Business services', 'cmdb_ci_service_business', 'nameSTARTSWITHVLS ', 31],
  ['Services', 'Technical services', 'cmdb_ci_service_technical', 'nameSTARTSWITHVLS ', 4],
  ['Services', 'Service offerings', 'service_offering', 'nameSTARTSWITHVLS ', 12],
  ['Services', 'SLA definitions', 'contract_sla', null, null],

  ['History', 'Incidents', 'incident', 'correlation_idSTARTSWITHVLS-HIST-INC', 4500],
  ['History', 'Changes', 'change_request', 'correlation_idSTARTSWITHVLS-HIST-CHG', 1500],
  ['History', 'Problems', 'problem', 'correlation_idSTARTSWITHVLS-HIST-PRB', 7],
  ['History', 'Outages', 'cmdb_ci_outage', 'cmdb_ci.nameSTARTSWITHVLS ', 640],

  ['Operations', 'Capacity metrics', 'u_capacity_metric', null, 175000],
  ['Operations', 'Monitoring events', 'u_monitoring_event', null, 16700],
  ['Operations', 'Demo advisories', 'u_network_vulnerability', null, 8],
  ['Operations', 'Advisory to device links', 'u_network_vulnerability_ci', null, 455],
  ['Operations', 'Release waves', 'u_network_release', null, 8],
  ['Operations', 'Knowledge articles', 'kb_knowledge', null, null]
];

/* The loader's design, per kind of site: access points and switches. Edges
   and firewalls vary by site (legacy and dual-edge offices), so they are
   counted but not compared. Kept in step with the loader's 03_cmdb.py. */
const SITE_TIER = {
  DC1: 'T0', DC2: 'T0', DC3: 'T0',
  LON: 'T1', BOS: 'T1', ZRH: 'T1', SIN: 'T1',
  NCL: 'T2', GNT: 'T2', RAL: 'T2', PNQ: 'T2', JUR: 'T2', LDS: 'T2', ORK: 'T2', IND: 'T2',
  OXF: 'T3', SAN: 'T3', SHA: 'T3',
  PAR: 'T4', MAD: 'T4', MIL: 'T4', MUC: 'T4', WAW: 'T4', DXB: 'T4', JNB: 'T4',
  TOR: 'T4', MEX: 'T4', SAO: 'T4', SYD: 'T4', TYO: 'T4', BOM: 'T4'
};
const DESIGN = {
  T0: { ap: 0, switch: 2 },
  T1: { ap: 400, switch: 48 },
  T2: { ap: 120, switch: 17 },
  T3: { ap: 200, switch: 22 },
  T4: { ap: 10, switch: 2 }
};
/* Records the old console's site copy made carry this at the start of their
   comments. They are not the loader's, and the public pages leave them out. */
const MARKER = 'Loaded by the Netwik console';
const MARKED = 'commentsSTARTSWITH' + MARKER;

const CLASS_KEY = {
  cmdb_ci_wap_network: 'ap', cmdb_ci_ip_switch: 'switch', cmdb_ci_ip_router: 'edge',
  cmdb_ci_ip_firewall: 'firewall'
};

const FIELDS = [
  ['cmn_location', 'u_site_code'],
  ['cmn_location', 'u_site_tier'],
  ['cmn_location', 'u_gxp'],
  ['cmdb_ci', 'u_site_code'],
  ['cmdb_ci', 'u_device_role'],
  ['cmdb_ci', 'u_software_version'],
  ['cmdb_hardware_product_model', 'u_device_family'],
  ['cmdb_hardware_product_model', 'u_end_of_sale'],
  ['cmdb_hardware_product_model', 'u_end_of_support']
];

function verdictFor(count, expected) {
  if (count === null) return 'not readable';
  if (expected === null) return 'for information';
  if (count === 0) return 'empty';
  const ratio = count / expected;
  return ratio >= 0.5 && ratio <= 2 ? 'as expected' : 'unexpected volume';
}

export default async function handler(req, res) {
  if (methodOf(req) !== 'POST') { sendJson(res, 405, { error: 'Use POST.' }); return; }
  const session = requireSession(req);
  if (!session) { unauthorised(res); return; }

  const problem = configProblem();
  if (problem) { sendJson(res, 503, { error: problem }); return; }

  const started = Date.now();

  try {
    const customer = await findCustomer();
    const needsAttention = [];
    if (!customer) needsAttention.push('No company named like "Veridian" was found.');
    const scope = customer ? 'company=' + customer.sys_id : null;

    const counts = await mapLimited(COUNTS, 6, async function (entry) {
      const row = { group: entry[0], what: entry[1], table: entry[2], expected: entry[4] };
      let query = entry[3];
      if (query && query.indexOf('CUSTOMER') === 0) {
        if (!scope) { row.verdict = 'no customer'; return row; }
        query = scope + query.slice('CUSTOMER'.length);
      }
      try {
        row.count = await countRecords(entry[2], { query: query || undefined });
      } catch (error) {
        row.count = null;
        row.note = error && error.message ? error.message : 'could not count';
      }
      row.verdict = verdictFor(row.count, entry[4]);
      return row;
    });
    counts.forEach(function (row) {
      if (row.verdict !== 'as expected' && row.verdict !== 'for information') {
        needsAttention.push(row.what + ' (' + row.table + '): ' + row.verdict
          + (row.count !== null && row.count !== undefined ? ', ' + row.count + ' against about ' + row.expected : ''));
      }
    });

    const fields = await mapLimited(FIELDS, 4, function (entry) {
      return probeField(entry[0], entry[1]);
    });
    fields.forEach(function (f) {
      if (f.present === false) needsAttention.push('Field ' + f.table + '.' + f.field + ' is not defined.');
    });

    const flowTables = await mapLimited(TABLE_NAMES, 4, probeTable);
    flowTables.forEach(function (t) {
      if (t.exists !== true) needsAttention.push('Flow table ' + t.table + ' is missing.');
    });

    /* What the matcher depends on. */
    let data = null;
    if (scope) {
      const total = await countRecords('cmdb_ci_netgear', { query: scope });
      const withVersion = await countRecords('cmdb_ci_netgear', { query: scope + '^firmware_versionISNOTEMPTY' });
      const exposedInside = await countRecords('cmdb_ci_netgear', {
        query: scope + '^internet_facing=true^sys_class_name!=cmdb_ci_ip_router^sys_class_name!=cmdb_ci_ip_firewall'
      });
      data = { devices: total, withVersion: withVersion, internetFacingButShouldNotBe: exposedInside };
      if (total && withVersion < total) {
        needsAttention.push((total - withVersion) + ' of ' + total + ' devices have no firmware_version, so the matcher cannot see them.');
      }
      if (exposedInside) {
        needsAttention.push(exposedInside + ' devices other than edges and firewalls are marked internet facing.');
      }
    }

    /* Per site, against the design, and duplicates. */
    let sites = null;
    let duplicates = null;
    if (scope) {
      const grouped = await groupCounts('cmdb_ci_netgear', { query: scope, groupBy: 'u_site_code,sys_class_name' });
      const bySite = {};
      grouped.forEach(function (g) {
        const code = g.keys.u_site_code || '(none)';
        if (!bySite[code]) bySite[code] = { site: code, tier: SITE_TIER[code] || null, ap: 0, switch: 0, edge: 0, firewall: 0, other: 0, total: 0 };
        bySite[code][CLASS_KEY[g.keys.sys_class_name] || 'other'] += g.count;
        bySite[code].total += g.count;
      });
      sites = Object.keys(bySite).sort().map(function (code) {
        const row = bySite[code];
        const design = row.tier ? DESIGN[row.tier] : null;
        if (!design) {
          needsAttention.push('Devices with site code ' + code + ', which is not one of the 31 sites: ' + row.total + '.');
        } else if (row.ap !== design.ap || row.switch !== design.switch) {
          row.design = design;
          needsAttention.push(code + ' (' + row.tier + '): ' + row.ap + ' access points and ' + row.switch
            + ' switches, against a design of ' + design.ap + ' and ' + design.switch + '.');
        }
        return row;
      });
      /* For a site over its design, how the names begin and when the records
         were made, so a second copy can be told from the first. */
      const over = sites.filter(function (row) { return row.design && row.ap > row.design.ap; });
      await mapLimited(over, 3, async function (row) {
        const recs = await getRecords('cmdb_ci_netgear', {
          query: scope + '^u_site_code=' + row.site, fields: ['name', 'sys_created_on', 'comments'], limit: 2000
        });
        const groups = {};
        recs.forEach(function (rec) {
          const name = String(rec.name || '');
          const key = name.split('-')[0] + '- created ' + String(rec.sys_created_on || '').slice(0, 13) + 'h';
          if (!groups[key]) groups[key] = { count: 0, example: name, comments: String(rec.comments || '').slice(0, 80) };
          groups[key].count++;
        });
        row.copies = groups;
        return null;
      });

      Object.keys(SITE_TIER).forEach(function (code) {
        if (!bySite[code]) needsAttention.push('No devices at ' + code + '.');
      });

      const sameName = await groupCounts('cmdb_ci_netgear', { query: scope, groupBy: 'name', having: 'count^name^>^1' });
      const sameSerial = await groupCounts('cmdb_ci_netgear', {
        query: scope + '^serial_numberISNOTEMPTY', groupBy: 'serial_number', having: 'count^serial_number^>^1'
      });
      duplicates = {
        names: sameName.length,
        nameExamples: sameName.slice(0, 10).map(function (g) { return g.keys.name + ' x' + g.count; }),
        serials: sameSerial.length,
        serialExamples: sameSerial.slice(0, 10).map(function (g) { return g.keys.serial_number + ' x' + g.count; })
      };
      if (sameName.length) needsAttention.push(sameName.length + ' device names are used more than once.');
      if (sameSerial.length) needsAttention.push(sameSerial.length + ' serial numbers are used more than once.');
    }

    /* The numbers the public pages quote.

       The old console's site copy marked every record it made. At most sites
       the loader later adopted those copies, because their names match its
       own (EU-, US-, AS-). A marked device under any other prefix is one the
       loader could not recognise, so it built its own beside it: those are
       the duplicates. They are left out of every count below, and counted
       separately, with whatever points at them. */
    let estate = null;
    if (scope) {
      const DUP_QUERY = MARKED + '^nameNOT LIKEEU-^nameNOT LIKEUS-^nameNOT LIKEAS-';
      const doubled = (await groupCounts('cmdb_ci_netgear', { query: scope + '^' + DUP_QUERY, groupBy: 'u_site_code' }))
        .map(function (g) { return g.keys.u_site_code; }).filter(Boolean).sort();
      const DUP = doubled.length ? DUP_QUERY : null;
      /* Every condition of a dot-walked query needs the prefix: ServiceNow
         reads an unprefixed one against the outer table, finds no such field
         and ignores it. */
      const via = function (field) {
        return DUP_QUERY.split('^').map(function (t) { return field + '.' + t; }).join('^');
      };

      const clean = async function (table, query) {
        const all = await countRecords(table, { query: query });
        const dup = DUP ? await countRecords(table, { query: query + '^' + DUP }) : 0;
        return { count: (all || 0) - (dup || 0), duplicates: dup || 0 };
      };
      const kinds = {};
      await mapLimited(Object.keys(CLASS_KEY), 4, async function (table) {
        kinds[CLASS_KEY[table]] = await clean(table, scope);
        return null;
      });
      const four = 'sys_class_nameINcmdb_ci_wap_network,cmdb_ci_ip_switch,cmdb_ci_ip_router,cmdb_ci_ip_firewall';
      const minus = async function (groupBy) {
        const all = await groupCounts('cmdb_ci_netgear', { query: scope + '^' + four, groupBy: groupBy });
        const dup = DUP ? await groupCounts('cmdb_ci_netgear', { query: scope + '^' + four + '^' + DUP, groupBy: groupBy }) : [];
        return all.map(function (g) {
          const d = dup.filter(function (x) { return x.keys[groupBy] === g.keys[groupBy]; })[0];
          return { key: g.keys[groupBy], count: g.count - (d ? d.count : 0) };
        }).filter(function (g) { return g.key && g.count > 0; });
      };
      const makerRows = await minus('manufacturer');
      const makerNames = {};
      if (makerRows.length) {
        (await getRecords('core_company', { query: 'sys_idIN' + makerRows.map(function (m) { return m.key; }).join(','), fields: ['sys_id', 'name'], limit: 20 }))
          .forEach(function (c) { makerNames[c.sys_id] = c.name; });
      }
      estate = {
        doubledSites: doubled,
        kinds: kinds,
        fourKinds: kinds.ap.count + kinds.switch.count + kinds.edge.count + kinds.firewall.count,
        controllers: await clean('cmdb_ci_netgear', scope + '^nameLIKEWLC'),
        allNetworkDevices: await clean('cmdb_ci_netgear', scope),
        internetFacing: await clean('cmdb_ci_netgear', scope + '^' + four + '^internet_facing=true'),
        makers: makerRows.map(function (m) { return { name: makerNames[m.key] || m.key, count: m.count }; }),
        modelsUsed: (await minus('model_id')).length,
        circuits: await countRecords('u_cmdb_ci_circuit', {}),
        history: {
          incidents: await countRecords('incident', { query: 'correlation_idSTARTSWITHVLS-HIST-INC' }),
          changes: await countRecords('change_request', { query: 'correlation_idSTARTSWITHVLS-HIST-CHG' }),
          problems: await countRecords('problem', { query: 'correlation_idSTARTSWITHVLS-HIST-PRB' }),
          outages: await countRecords('cmdb_ci_outage', { query: 'cmdb_ci.nameSTARTSWITHVLS ' }),
          capacityReadings: await countRecords('u_capacity_metric', {})
        },
        pointingAtDuplicates: DUP ? {
          relationshipsAsParent: await countRecords('cmdb_rel_ci', { query: via('parent') }),
          relationshipsAsChild: await countRecords('cmdb_rel_ci', { query: via('child') }),
          advisoryLinks: await countRecords('u_network_vulnerability_ci', { query: via('u_ci') }),
          capacityReadings: await countRecords('u_capacity_metric', { query: via('u_ci') }),
          monitoringEvents: await countRecords('u_monitoring_event', { query: via('u_node') }),
          incidents: await countRecords('incident', { query: via('cmdb_ci') }),
          changes: await countRecords('change_request', { query: via('cmdb_ci') })
        } : null,
        duplicateNameExamples: DUP ? (await getRecords('cmdb_ci_netgear', { query: scope + '^' + DUP, fields: ['name'], limit: 5 }))
          .map(function (r) { return r.name; }) : []
      };
      if (estate.allNetworkDevices.duplicates) {
        needsAttention.unshift(estate.allNetworkDevices.duplicates + ' devices at ' + doubled.join(', ')
          + ' are second copies: their comments start "' + MARKER + '" and the same site also holds the loader\'s own records. '
          + 'The counts under estate leave them out.');
      }
    }

    sendJson(res, 200, {
      ok: true,
      ready: needsAttention.length === 0,
      instance: instanceHost(),
      checkedBy: session.u,
      elapsedMs: Date.now() - started,
      customer: customer ? { name: customer.name } : null,
      needsAttention: needsAttention,
      counts: counts,
      customFields: fields,
      flowTables: flowTables.map(function (t) { return { table: t.table, exists: t.exists, rows: t.count }; }),
      matcherData: data,
      sites: sites,
      estate: estate,
      duplicates: duplicates
    });
  } catch (error) {
    if (error instanceof ConfigError) { sendJson(res, 503, { error: error.message }); return; }
    if (error instanceof ServiceNowError) { sendJson(res, 502, { error: error.message, detail: error.detail }); return; }
    sendJson(res, 500, { error: 'Check failed: ' + (error && error.message ? error.message : 'unknown') });
  }
}
