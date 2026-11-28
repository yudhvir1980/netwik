# What is on the ServiceNow instance: Veridian Life Sciences, managed by Netwik

This file describes the demo data that the VLS loader builds on the ServiceNow developer instance. It is for the Netwik agentic AI app: use it to know what exists, where it lives and how to query it, so you can build use cases on top of it.

Everything here is **fictional demo data**. Advisory IDs (`VLS-DEMO-...`) are made up, lifecycle dates are illustrative, and email domains end in `.example`.

## 1. Rules to know before querying

- **The instance is rebuilt often.** Developer instances are reset, then rebuilt from scratch with one button. After a rebuild, `sys_id`s and ticket numbers (INC..., CHG..., PRB...) all change. Never store them. Look records up by their stable keys:

  | Record | Stable key |
  | --- | --- |
  | Users | `user_name` |
  | Groups, CIs, locations, services, models | `name` |
  | History tickets | `correlation_id` |
  | Advisories | `u_advisory_id` |
  | Releases | `u_name` |
  | Knowledge articles | `short_description` |
- **Names never change between rebuilds.** Every rebuild produces exactly the same names, versions and stories.
- **Dates are relative to the build.** History covers the 12 months before the last build, so "6 days ago" means 6 days before the build ran.
- **ServiceNow ignores unknown fields in a query.** A filter on a field that doesn't exist matches *every* row. Spell custom `u_` fields exactly as written here.
- **One company owns everything.** Every CI and ticket belongs to the company `Veridian Life Sciences plc`. The provider is the company `Netwik`.
- **Two customer schemes.** CIs have `support_group` set to the Netwik engineering team, and `managed_by_group` set to the customer's regional `VLS-Site-IT-{EMEA|AMER|APAC}` group.

## 2. The customer and its sites

Veridian Life Sciences is a pharmaceutical company with 31 sites in 3 regions. Netwik manages the network: Cisco Catalyst SD-WAN, LAN and wireless, and Palo Alto firewalls.

| Tier | Meaning | Service offering | Sites |
| --- | --- | --- | --- |
| T0 | Data centre | Gold 99.95% | DC1 Slough, DC2 Ashburn, DC3 Singapore |
| T1 | Campus / HQ | Gold 99.95% | LON London HQ, BOS Boston, ZRH Zurich, SIN Singapore Hub |
| T2 | Manufacturing plant (**GxP regulated**) | Gold 99.95% | NCL Newcastle, GNT Ghent, RAL Raleigh, PNQ Pune, JUR Jurong, LDS Leeds, ORK Cork, IND Indianapolis |
| T3 | R&D lab | Silver 99.9% | OXF Oxford, SAN San Diego, SHA Shanghai |
| T4 | Sales / branch office | Bronze 99.5% | PAR Paris, MAD Madrid, MIL Milan, MUC Munich, WAW Warsaw, DXB Dubai, JNB Johannesburg, TOR Toronto, MEX Mexico City, SAO Sao Paulo, SYD Sydney, TYO Tokyo, BOM Mumbai |

The regions are EMEA (CI name prefix `EU`, hub DC1), AMER (`US`, hub DC2) and APAC (`AS`, hub DC3).

### Locations (`cmn_location`)

There are 127 locations in a four-level hierarchy: `VLS EMEA` > `VLS United Kingdom` > `VLS Newcastle Plant` > `VLS Newcastle Plant - Floor 2`. Site and floor records carry three custom fields:
- `u_site_code` (e.g. `NCL`)
- `u_site_tier` (`T0` to `T4`)
- `u_gxp` (true for T2 plants)

### Network design per tier

| Tier | SD-WAN edges | Firewalls | Switching | Wireless | WAN circuits |
| --- | --- | --- | --- | --- | --- |
| T0 | 2 × C8500 | 2 × PA-5420 (perimeter) + 2 × PA-3440 (internal) | 2 × Nexus 93180 | 2 × C9800-80 WLC | 2 MPLS 2 Gb + 2 DIA 10 Gb |
| T1 | 2 × C8300 | 2 × PA-3430 | 2 core C9606R, 6 dist C9500, 40 access C9300 | 2 × C9800-40, 400 APs | MPLS + DIA 1 Gb |
| T2 | 2 × C8300 | 2 × PA-3410 (IT/OT boundary) | 2 core C9500, 12 access C9300, 3 industrial IE3400 | 2 × C9800-L, 120 APs | MPLS + DIA 500 Mb |
| T3 | 2 × C8300 | 2 × PA-3410 | 2 core C9500, 20 access C9300 | 2 × C9800-40, 200 APs | MPLS + DIA 1 Gb |
| T4 | 1 × C8200 or vEdge 1000 (2 at TOR, SYD, TYO, BOM) | none | 2 access C9200 | 10 APs on the regional DC's WLC | Broadband 200 Mb + LTE 100 Mb |

**Shared controllers:**
- **DC1:** vManage ×2, vSmart, vBond, Panorama.
- **DC2:** vManage, vSmart, vBond, Panorama.

**Carriers by region:**

| Region | MPLS | Internet | Broadband / LTE |
| --- | --- | --- | --- |
| EMEA | BT | Colt | Vodafone |
| AMER | Verizon | Lumen | Verizon |
| APAC | Tata Communications | Singtel | Singtel |

London uses Vodafone for internet, and Sydney uses Telstra for everything.

## 3. CMDB

### Totals

3,856 network devices, 68 WAN circuits and about 7,300 relationships.

| Role code | Device | Count | Table |
| --- | --- | --- | --- |
| AP | Wireless access point | 3,290 | `cmdb_ci_wap_network` |
| ASW / CSW / DSW / IES | Access / core / distribution / industrial switch | 342 / 36 / 24 / 24 | `cmdb_ci_ip_switch` |
| WE | SD-WAN edge | 53 | `cmdb_ci_ip_router` |
| FW | Palo Alto firewall | 42 | `cmdb_ci_ip_firewall` |
| WLC | Wireless LAN controller | 36 | `cmdb_ci_netgear` |
| VMAN / VSMT / VBND / PAN | vManage / vSmart / vBond / Panorama | 3 / 2 / 2 / 2 | `cmdb_ci_netgear` |
| MPLS / INET / BB / LTE | WAN circuit | 68 | `u_cmdb_ci_circuit` (extends `cmdb_ci`) |

### Device names

CI names follow `{region prefix}-{site code}-{ROLE}{nn}`:
- examples: `EU-LON-FW01`, `AS-PNQ-WE02`, `US-BOS-CSW01`;
- APs and access switches use 4 and 3 digits: `EU-NCL-AP0002`, `EU-LON-ASW014`;
- circuits follow the same pattern: `AS-PNQ-MPLS01`, `EU-PAR-BB01`.

### Fields on every device

| Field | Meaning |
| --- | --- |
| `u_site_code` | Site code, e.g. `NCL` |
| `u_device_role` | Role, e.g. "SD-WAN edge (Viptela)" |
| `u_software_version` | Software version (`firmware_version` holds the same value) |
| `model_id`, `manufacturer` | Hardware model and maker |
| `serial_number`, `ip_address` | |
| `location` | Site, or floor for APs |
| `support_group` | The Netwik L3 team |
| `managed_by_group` | `VLS-Site-IT-{region}` |
| `internet_facing` | **true only for edges (WE) and firewalls (FW)**; false for everything else |
| `short_description` | Model, site and tier, plus GxP, HA role and zone where relevant |

Circuits carry these fields instead:

| Field | Meaning |
| --- | --- |
| `u_carrier` | Carrier name |
| `u_circuit_id` | Carrier circuit ID |
| `u_bandwidth_mbps` | Bandwidth in Mbps |
| `u_transport_type` | MPLS, DIA, broadband or LTE |
| `u_tloc_color` | `mpls`, `biz-internet`, `public-internet` or `lte` |
| `u_contract_end` | Contract end date |

### Hardware models (`cmdb_hardware_product_model`)

There are 23 models. Each one has `u_device_family`, `u_end_of_sale` and `u_end_of_support`. Those with past or near end dates:

| Model | End of sale | End of support |
| --- | --- | --- |
| Cisco vEdge 1000 | 2021-08-01 | **2026-07-31 (passed)** |
| Cisco Aironet 2802I AP | 2021-10-31 | **2026-10-31 (passed)** |
| Palo Alto PA-3220 | 2023-08-31 | 2028-08-31 |
| Cisco Catalyst 9300-48P | 2025-10-30 | 2030-10-31 |

### Software trains in use

| Family | Versions |
| --- | --- |
| Catalyst 8000 edges | 17.12.3a, 17.9.5a, 17.6.6a |
| vEdge | 20.6.5, 20.3.8 |
| Catalyst 9k switches | 17.12.3, 17.9.5, 17.6.6, 16.12.11 |
| Industrial IE3400 switches | 17.9.5, 17.6.6 |
| WLCs | 17.12.3, 17.9.5, 17.6.6 |
| APs | Same version as their WLC |
| Nexus | 10.3(5), 9.3(13) |
| PAN-OS | 11.1.4-h7, 10.2.11-h1, 10.1.14-h4 |
| SD-WAN controllers | 20.12.3 |

HA pairs share a version.

### Services

**Business services (`cmdb_ci_service_business`):** one per site, 31 in total.
- Named `VLS {service} - {site name}`, e.g. `VLS Manufacturing Execution - Newcastle Plant`.
- Each depends on the site's key devices: edges, firewalls, core switches and WLCs (edges and access switches at T4).
- Each also depends on the matching technical service offerings.

**Technical services:** 4 in total: `VLS SD-WAN Service`, `VLS Network Security Service`, `VLS LAN Service` and `VLS Wireless Service`.

**Service offerings:** 12, named `VLS {technical service} - Gold|Silver|Bronze`.

### Relationships (`cmdb_rel_ci`)

The relationship types are:
- `Depends on::Used by`, between services and devices;
- `Connects to::Connected by`: edge > firewall > core > distribution/access > AP, and edge > circuit;
- `Managed by::Manages`: AP > WLC, edge > vManage, firewall > Panorama.

## 4. People and groups

There are 847 people:
- **810 at VLS.** User names are `vls.first.last`. Executives are at London HQ. Each site has a site lead, a Site IT Lead and staff.
- **37 at Netwik.** User names are `netwik.first.last`.

There are 9 departments, named `VLS {name}`. "Information Security" and "Quality Assurance" are among them.

### Groups (`sys_user_group`, 34)

| Owner | Groups |
| --- | --- |
| VLS | `VLS-ServiceDesk-L1`, `VLS-Site-IT-EMEA/AMER/APAC`, `VLS-CAB-Network` |
| Netwik operations | `Netwik-NOC-L2`, `Netwik-LAN-L3`, `Netwik-SDWAN-L3`, `Netwik-Wireless-L3`, `Netwik-Security-L3`, `Netwik-Change-Management`, `Netwik-Problem-Management`, `Netwik-Capacity-Availability`, `Netwik-Release-Management`, `Netwik-Account-Management` |
| Vendors and carriers | `Vendor-Cisco-TAC`, `Vendor-PaloAlto-Support`, `Vendor-Carrier-{BT, Vodafone, Colt, Verizon, Lumen, Tata, Singtel, Telstra}` |
| Vulnerability management | `VLS-CTO-Office` (approves risk exceptions), `VLS-Security-Operations` (holds the risk register), `VLS-Command-Centre` (24x7 bridge), `VLS-SRE`, `VLS-QA-Validation` (GxP quality gate), `Netwik-Vulnerability-Management` (the agents work as members of this group), `CAB-Emergency` (chaired by the Netwik Change Manager), `Vendor-Cisco-PSIRT`, `Vendor-PaloAlto-PSIRT` |

Approval groups use the `itil` group type, because the instance has no "approval" type.

### Key role holders

You can find them by `title`.

**VLS:**

| Area | Titles |
| --- | --- |
| Executives | Chief Executive Officer, Chief Financial Officer, Chief Information Officer |
| Technology | Head of Infrastructure, Service Owner - Network, Network Architect, Regional IT Manager - {region} |
| Service desk | Service Desk Team Lead and Analysts |
| Each site | `Site Director - {site}` (`Data Centre Manager` at T0, `Office Manager` at T4), `Site IT Lead - {site}` |

**VLS vulnerability flow:**

| Group | Titles |
| --- | --- |
| VLS-CTO-Office | Chief Technology Officer, Head of Technology Risk |
| VLS-Security-Operations | Chief Information Security Officer, Head of Security Operations, Vulnerability Manager, Security Analyst ×2 |
| VLS-Command-Centre | Command Centre Shift Lead ×3 |
| VLS-SRE | Head of Site Reliability, Site Reliability Lead - EMEA / - AMER |
| VLS-QA-Validation | Quality Assurance Director, Validation Lead ×2 |

**Netwik:**

| Area | Titles |
| --- | --- |
| Account | Client Executive Director, Service Delivery Manager |
| NOC | NOC Manager, NOC Engineer ×10 |
| Engineering (each team: lead + 3 engineers) | LAN, SD-WAN, Wireless, Security (Firewall Engineer) |
| Service management | Change Manager, Problem Manager, Capacity & Availability Manager, Release Manager |
| Vulnerability management | Vulnerability Management Lead, Vulnerability Analyst ×2, Security Lead |

## 5. Service levels

- **SLA definitions (`contract_sla`):**

  | Priority | Response | Resolution | Clock |
  | --- | --- | --- | --- |
  | P1 | 15 min | 2 h | 24x7 |
  | P2 | 30 min | 8 h | 24x7 |
  | P3 | 4 h | 3 business days | Business hours |
  | P4 | 8 h | 5 business days | Business hours |
- **Schedules (`cmn_schedule`):**
  - `VLS Business Hours Mon-Fri 08-18`
  - `VLS GxP Change Window Sat 22-Sun 06`
  - `VLS Blackout - Year-end freeze`
  - `VLS Blackout - Newcastle GxP validation`
  - `VLS Emergency CAB on demand 24x7`
  - `VLS Quality review window`
- **Incident subcategories under `network`:** `sdwan`, `lan`, `wireless` and `firewall`. Contact type `monitoring` is used for alerts.
- **Business services:** owned by the site lead and managed by the Netwik Service Delivery Manager, with `VLS-CAB-Network` as change control.
- **Not present:** on-call rotas. They need the On-Call Scheduling plugin, which is not active.

## 6. Twelve months of history

History tickets were loaded with business rules off, so they kept their past dates and closed states. No SLA timers are attached; the outcome is in `made_sla`. Each ticket has `correlation_id = VLS-HIST-{INC|CHG|PRB}-nnnnn` and `correlation_display = VLS demo history`.

| Table | Count | Notes |
| --- | --- | --- |
| `incident` | ~4,500 | Linked to CI, business service, service offering, location and assignment group; `reassignment_count`, `caused_by` change, `problem_id`, `parent_incident` |
| `change_request` | ~1,500 | Standard (firewall rules, VLANs, AP upgrades), normal and emergency, with implementation, backout and test plans and `close_code` |
| `problem` | 7 | |
| `sys_journal_field` | ~9,200 | Work notes on incidents |
| `cmdb_ci_outage` | ~640 | Outages and degradations against business services |

## 7. Operations data

| Table | Contents |
| --- | --- |
| `u_capacity_metric` | ~175,000 daily rows (`u_ci`, `u_metric`, `u_date`, `u_value`, `u_threshold`, `u_unit`). Metrics: WAN utilisation p95, CPU p95, session table utilisation p95, AP licence utilisation, peak client load, PoE budget used, app-route loss mpls (Pune) |
| `u_monitoring_event` | ~16,700 events from vManage, Orion, Panorama and Catalyst Center (`u_source`, `u_node`, `u_node_name`, `u_metric`, `u_severity`, `u_message`, `u_event_time`, `u_incident`) |
| `u_network_vulnerability` | 8 demo advisories (`u_advisory_id`, `u_title`, `u_vendor`, `u_product`, `u_cvss`, `u_affected_versions`, `u_fixed_versions`, `u_published`, `u_due`, `u_state`) |
| `u_network_vulnerability_ci` | 455 links from advisories to CIs, matched by software version (`u_status` Exposed or Remediated) |
| `u_network_release` | 8 upgrade waves (`u_name`, `u_product_family`, `u_target_version`, `u_wave`, `u_state`, `u_planned_start`/`u_planned_end`, `u_vulnerability`, `u_scope`, `u_notes`) |
| `kb_knowledge` | 22 Netwik runbooks in the IT knowledge base |

### Demo advisories

| ID | Title | CVSS | State |
| --- | --- | --- | --- |
| VLS-DEMO-CSCO-2026-01 | IOS XE web UI privilege escalation | 9.8 | Remediated |
| VLS-DEMO-CSCO-2026-02 | SD-WAN Manager authentication bypass | 9.1 | Remediated |
| VLS-DEMO-CSCO-2026-03 | IOS XE SNMP DoS (17.6, 16.12, 17.9) | 7.5 | In progress |
| VLS-DEMO-CSCO-2026-04 | Catalyst 9800 CAPWAP DoS (17.6, 17.9) | 8.6 | In progress |
| VLS-DEMO-CSCO-2026-05 | vEdge RCE, **no fix for end-of-life hardware** | 8.8 | Open |
| VLS-DEMO-CSCO-2026-06 | IOS XE SD-WAN tunnel DoS (17.6, 17.9) | 7.4 | In progress |
| VLS-DEMO-PAN-2026-01 | PAN-OS GlobalProtect command injection (10.1, 10.2), published 12 days before the build | 10.0 | Open |
| VLS-DEMO-PAN-2026-02 | PAN-OS management interface auth bypass (10.1) | 8.8 | Remediated |

## 8. Vulnerability flow tables

The Netwik website's agents write to these tables. They **start empty**, and the loader only creates them. They hold 74 columns and match `lib/vuln-schema.js` in the website repository.

| Table | Purpose |
| --- | --- |
| `u_vulnerability_advisory` | Advisory received; vendor (`core_company`), CVSS, severity, exploited, affected and fixed versions, qualifying condition, state, supersedes |
| `u_vulnerable_item` | Advisory × CI: version matched, qualified, internet facing, site code, GxP, risk band, remediation due, state, exclusion reason, change, exception |
| `u_qualification_task` | Question to an assigned group to confirm a condition (device group, condition, answer, answered by/at) |
| `u_risk_exception` | Risk acceptance for unremediable devices: compensating control, justification, requested and approved by, expiry, review date, residual risk |
| `u_stakeholder_notification` | Message to an audience group per stage: content, released by, sent at, acknowledged by |
| `u_agent_run` | One agent run per advisory: started by, mode, state, times, cost |
| `u_agent_run_stage` | Each stage of a run: input, output, tokens, cost, approved by, state |

**Keep the two advisory stores apart.** The demo advisories (section 7) are background history. Write new agent work to the flow tables only.

## 9. Planted problems for the agents to find

These are deliberate, and they are the core of the demo stories.

| # | Story | Where to see it |
| --- | --- | --- |
| 1 | **Newcastle floor 2 legacy APs.** All APs on `VLS Newcastle Plant - Floor 2` (and ~20% of other NCL APs) are Aironet 2802 (end of support passed). They keep the NCL WLC pair stuck on 17.9.5. | `cmdb_ci_wap_network` with `u_site_code=NCL` |
| 2 | **40 repeat incidents with no problem record.** "Clients dropping on EU-NCL-AP…", closed with a workaround (power-cycle). The agent should propose a problem. There is also no KB article. | incidents with `short_descriptionLIKENewcastle floor 2` |
| 3 | **Blocked WLC upgrade.** A cancelled change "Upgrade EU-NCL-WLC01 HA pair to 17.12.3" (CAB: APs unsupported after 17.9). Release "Catalyst 9800 WLC 17.12.3" is `Blocked`. | `change_request` state cancelled; `u_network_release` |
| 4 | **Pune PA-3220 firewalls.** An ageing pair on PAN-OS 10.1.14-h4, exposed to VLS-DEMO-PAN-2026-01 (CVSS 10, internet facing, GxP site). | `AS-PNQ-FW01/02` |
| 5 | **Pune MPLS degradation.** About 45 weekly app-route SLA violations on TLOC mpls, and weekly loss spikes in capacity data. Only a few are linked to the open problem "Recurring app-route SLA violations on Pune MPLS transport" (no root cause yet). No KB article. SD-WAN SLA breaches cluster on Pune. | incidents on `AS-PNQ-WE0*`; `u_capacity_metric` "App-route loss mpls" |
| 6 | **Pune major incident 6 days before the build.** Both transports down for ~2.6 h (shared fibre duct). 12 duplicate child incidents, and a 60-event BFD alert storm. Puts Pune's Gold 99.95% in breach for the month. | parent incident "MAJOR: Pune Plant isolated…" |
| 7 | **End-of-life vEdge 1000 at PAR, MAD, MIL, WAW.** VLS-DEMO-CSCO-2026-05 has no software fix. Paris reboots under memory pressure (known error problem, 3 incidents). Refresh release "vEdge 1000 to Catalyst 8200" is `Planned`. | `cmdb_ci_ip_router` with model vEdge 1000 |
| 8 | **London core crash.** Change "IOS XE upgrade EU-LON-CSW01" with a weak backout ("Rollback if needed") failed and caused a P1 outage (`caused_by`). Closed problem with RCA. | major incident ~120 days before build |
| 9 | **London firewall HA flaps.** `EU-LON-FW01/02` fail over every few weeks: 6 incidents, a known error problem with workaround (HA1 DAC cable). | problem "Intermittent HA failover…" |
| 10 | **Weak change plans.** ~15% of normal changes have "Upgrade the device." / "Rollback if needed." / "Check it works." | `change_request.backout_plan=Rollback if needed.` |
| 11 | **Risky firewall rules.** ~18% of firewall rule requests use any source, any port, no expiry or a duplicate rule. Some caused "LIMS/MES/SAP unreachable after last night's firewall change" incidents the next morning (`caused_by`). | standard changes "Firewall rule request…" |
| 12 | **GxP violations and collisions.** Plants have normal changes "(business hours)" outside the Sat 22:00–Sun 06:00 window. Future changes on T1/T2 core switches collide (an IOS XE upgrade and a VLAN change 30 minutes apart on the same CI). An SD-WAN template change was pushed to every site at once (two sites lost connectivity). | `change_request` |
| 13 | **Misrouted tickets.** ~8% of SD-WAN and firewall incidents bounced between the two teams (`reassignment_count` 3–5). | `reassignment_count>=3` |
| 14 | **Capacity heading for limits.** London MPLS and Pune internet above 80% p95. London WLC at 94% of AP licences. London Wi-Fi peak client load trending to 85% in ~6 weeks. EU-LON-FW01 session table rising towards 85%. 4 London access switches near their PoE budget. | `u_capacity_metric` |
| 15 | **Stalled release.** "IOS XE 17.12.3 - wave 2" is ~30% behind (GxP windows limit progress). A few access switches are still on 16.12. | `u_network_release` |
| 16 | **CMDB health gaps.** ~3% of devices have no support group, and ~5% have no serial number. | `support_groupISEMPTY`, `serial_numberISEMPTY` |
| 17 | **Unpatchable kit for exceptions.** vEdge 1000 and Aironet 2802 are past end of support, so they need a `u_risk_exception` signed by VLS-CTO-Office. | models table |

## 10. Live demo incidents (only when created before a demo)

The loader can create 7 live incidents the normal way, so their SLA timers run. They have `correlation_display = VLS live demo` and `correlation_id = VLS-LIVE-...`. Query them with `correlation_display=VLS live demo^active=true`. They may not exist at any given moment.

| Priority | Ticket | Purpose |
| --- | --- | --- |
| P1 | Paris office offline: EU-PAR-WE01 not responding (single vEdge site) | Major incident handling |
| P2 | App-route SLA violation on AS-PNQ-WE01 TLOC mpls | Link to the Pune problem |
| P3 | Clients dropping on EU-NCL-AP0002, Newcastle floor 2 | Repeat-incident detection |
| P3 | "wifi rubbish on 2nd floor again", no CI or category | Auto-classification |
| P2 | London SAP not working for finance, unassigned, month-end close | Triage and routing |
| P3 | High session count on EU-LON-FW01 (84%) | Ties to the capacity trend |
| P4 | New desk ports needed for lab printers on floor 3 (EU-LON-ASW014) | Request fulfilment |

## 11. Useful queries (Table API `/api/now/table/{table}?sysparm_query=...`)

| Need | Table | Query |
| --- | --- | --- |
| All devices at a site | `cmdb_ci` | `u_site_code=PNQ` |
| Internet-facing devices | `cmdb_ci_hardware` | `internet_facing=true^u_site_codeISNOTEMPTY` |
| Devices on a software train | `cmdb_ci` | `u_software_versionSTARTSWITH17.9.` |
| Models past end of support | `cmdb_hardware_product_model` | `u_end_of_support<javascript:gs.now()` |
| GxP sites | `cmn_location` | `u_gxp=true^u_site_codeISNOTEMPTY^nameNOT LIKEFloor` |
| History incidents | `incident` | `correlation_idSTARTSWITHVLS-HIST-INC` |
| Problems | `problem` | `correlation_idSTARTSWITHVLS-HIST-PRB` |
| Exposed CIs per advisory | `u_network_vulnerability_ci` | `u_status=Exposed` (dot-walk `u_vulnerability.u_advisory_id`) |
| Group members | `sys_user_grmember` | `group.name=VLS-CTO-Office` |
| What a CI connects to | `cmdb_rel_ci` | `parent.name=EU-LON-CSW01` |

## 12. Use cases this data is built for

- **Zero-day / vulnerability triage.** Take a real Cisco PSIRT or Palo Alto advisory, then:
  - match it to CIs by `u_software_version` and model;
  - qualify it with `internet_facing`, GxP and tier;
  - write it to the flow tables;
  - raise remediation changes inside GxP windows;
  - send stakeholder notifications;
  - request a CTO-signed exception for unpatchable vEdge or Aironet kit.
- **Problem management.** Find repeat incidents with no problem (Newcastle), link loose incidents to the open problem (Pune), and draft RCA and KB articles for the two gaps.
- **Incident triage.** Classify vague tickets, route them correctly (misrouted SD-WAN/firewall tickets), correlate alert storms with major incidents, and calculate SLA and availability impact.
- **Change risk review.** Flag weak backout plans, risky firewall rules, GxP-window violations, collisions on the same CI and estate-wide template pushes. Learn from changes that caused incidents (`caused_by`).
- **Capacity forecasting.** Project when transports, WLC licences, firewall sessions and PoE budgets cross their thresholds.
- **Lifecycle and release planning.** Report end-of-support hardware, stalled waves, blocked dependencies (AP refresh before WLC upgrade) and version drift.
- **CMDB health.** Find missing support groups and serial numbers, and check that the relationships are complete.
- **Service reviews.** Produce monthly SLA and availability reports per site and offering for the Netwik Client Executive Director and Service Delivery Manager.
