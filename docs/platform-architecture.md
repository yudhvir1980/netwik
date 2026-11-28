# Agent platform architecture

Date: 28 November 2026, revision 4
Status: **sign-in, the ServiceNow client, matching and recorded runs are built. The website needs connecting to the rebuilt instance**
Relates to: `zero-day-vulnerability-management.md`, `instance.md`

Revision 4 removes everything about building or repairing the ServiceNow instance. That now belongs to a separate loader project, which builds the whole instance from scratch and is described in `instance.md`. The website only reads the instance and writes agent runs.

---

## 1. Decisions in force

| Ref | Decision |
|---|---|
| A1 | The site is live on **Vercel**, serving `netwik.co` |
| A2 | **One website, two zones.** A public zone anyone can read, and authenticated execution |
| A3 | **Vercel hobby plan**, for now. The commercial-use term is a known, accepted risk (section 4) |
| A4 | Mostly **workflows**, with **some genuinely open-ended agents** where they earn their place |
| A5 | ServiceNow is the data source. Claude is the model provider. It must be secure |
| A6 | **Two accounts, `yudhvir` and `admin`**, both with full rights. No role model in this phase |
| A7 | **Run state lives in ServiceNow**, in the `u_agent_run` and `u_agent_run_stage` tables |
| A8 | **Basic authentication to ServiceNow as the instance's admin account**, by choice, because it is a developer instance that is rebuilt often. The code, not the account, limits what the website can write |
| A9 | **Everything is publicly readable. Only execution is gated** (section 2) |
| A10 | **Vulnerability Response is not on the instance**, so the seven flow tables are custom. They are defined in `lib/vuln-schema.js` and created by the loader |
| A11 | **The website never changes the instance's shape or its estate.** It reads the CMDB, people, groups and tickets, and writes only to the seven flow tables. The instance is rebuilt often, so the website looks records up by name and never stores a `sys_id` between runs |

## 2. Public to read, authenticated to execute

| | Public | Needs a session |
|---|---|---|
| The marketing pages, the documents, the console page itself | Yes | |
| A recorded run, replayed from stored stage output | Yes | |
| Starting a run, any call to Claude, any call to ServiceNow, approving a gate | | **Yes** |

No anonymous visitor can cause a single token of spend or reach the ServiceNow instance, because every route that costs money or touches the instance checks the session first. Replay is the public product: a visitor sees a real recorded run at no cost. A replay must say it is a recording and when it ran. Only a live run may present itself as live.

## 3. Security and spend

1. **No credential ever reaches a browser.** The console calls only `api` routes on the same origin. ServiceNow is never called from client code.
2. **Secrets exist only as Vercel environment variables**, server side. `.env.example` lists them.
3. **The code limits what can be written.** The website signs in as admin, so `lib/servicenow-write.js` is the only guard: it refuses any table outside the seven flow tables. Keep the admin password long and random.
4. **A kill switch for spend.** `LIVE_CALLS_ENABLED` must be exactly `true` or no model call is made, whoever is signed in.
5. **No model where code will do.** Most stages never call Claude (section 5).
6. **Bounded calls.** Explicit `max_tokens` and effort on every call, and token usage stored with each run so spend is visible.

Vercel's built-in password protection is a paid feature, so sign-in is part of the application: two named accounts and a signed session cookie with no server-side store. Because the accounts are named, the audit trail records who started a run or approved a gate.

## 4. The hobby plan is the binding constraint

**Commercial use.** The hobby plan is for personal, non-commercial projects. Showing potential customers a managed service may be read as commercial. Do not demonstrate to a prospect from a hobby deployment.

**Function count.** Every file under `api/` counts towards the plan's function limit, which is why shared code lives in `lib/`. There are six functions today.

**Function duration.** The plan caps how long one function may run, and a demanding model call can take longer. Four answers, in the order to reach for them:

| # | Mechanism | Use it for |
|---|---|---|
| 1 | **Keep each model call bounded**: lower effort for routine stages, capped output, one artefact per stage | Most of the pipeline |
| 2 | **No model at all**: version matching, filtering, scoring, sequencing, collision checks | Most of the fourteen stages |
| 3 | **Managed Agents**, where Anthropic hosts the agent loop | Open-ended agents and anything multi-turn |
| 4 | **The Batch API**, asynchronous and half price | Pre-generating complete runs for replay |

The real duration of a representative call has not been measured. Measure it when the first model-backed stage is built, rather than guess.

## 5. Workflow and agent, divided

**Code, no model.** Version range comparison. Estate filtering. Exposure and criticality lookup. Risk arithmetic and deadlines. Wave sequencing. Collision and freeze checks. Post-change verification. These are deterministic, testable, free and identical on every run, which is what makes a live demo safe.

**One bounded model call.** Reading an advisory into structure. Drafting implementation, undo and test plans. Writing each audience's briefing. Explaining why a device was excluded. Drafting the executive summary.

**Open-ended agent, with tools.** Where the question is not known in advance:

| Candidate | Why it is open-ended |
|---|---|
| **Ask the estate** | "What breaks if the Singapore hub goes down during the freeze?" cannot be pre-planned. It needs read tools over ServiceNow and several turns |
| Advisory investigation when the parse is ambiguous | Deciding what a vague advisory covers may need several lookups |
| Root cause drafting and major incident summary | Assembling a timeline from scattered work notes is exploratory |

All three are multi-turn tool loops, which a short function cap cannot hold, so they run as Managed Agents sessions. The pipeline uses the Messages API.

**Model choice.** Use the current most capable Claude model, and check the model ID when the first model stage is built. Use high effort where a person will rely on the output, low for short classification, streaming for long output, and prompt caching on the stable parts of each stage prompt. Handle refusals: content about actively exploited flaws is where a model may decline, and unhandled that is a blank panel in front of a customer.

## 6. What exists now

| File | What it does |
|---|---|
| `lib/http.js` | Node request and response helpers. Handlers take `(req, res)`. Returning a Web Response does not fail loudly: the request hangs until the gateway times out |
| `lib/session.js` | Signed session cookie using `node:crypto` only. `HttpOnly`, `Secure`, `SameSite=Lax`, eight hour life |
| `lib/auth.js` | The two accounts, constant-time password comparison and the session guard |
| `api/login.js`, `api/logout.js` | Set and clear the cookie. Fixed delay on a failed sign-in |
| `api/me.js` | Public. Who is signed in, and whether model calls and the instance are configured |
| `lib/servicenow.js` | **Read-only** ServiceNow client. Credentials in the header, never a URL. Handles a hibernating instance, rejected credentials, a missing role and a missing table |
| `api/snow-check.js` | "Is the instance ready?" Compares the instance with `instance.md`: volumes, custom fields, the flow tables, and the versions and exposure data the matcher needs. Reads only |
| `lib/versions.js`, `lib/matcher.js`, `api/match-advisory.js` | Stage 2. Deterministic version comparison for IOS XE and PAN-OS, then the funnel from the whole estate to the short list needing action. Reads only |
| `lib/vuln-schema.js`, `lib/servicenow-write.js` | The seven flow tables, and the only write path. It refuses any table not in the schema |
| `api/run-advisory.js` | Stages 0, 2 and 3 recorded as a run: the advisory, the vulnerable items, the qualification tasks and one stage row each, with inputs, outputs and timings. Preview by default |
| `console.html`, `assets/js/console.js` | The console. Public to read, actions gated by the server |

Two deliberate simplifications, both reversible:

- **Passwords are plain environment variables**, not hashes. They are server side and encrypted at rest; hashing would defend mainly against a leak of the variables themselves.
- **There is no real rate limiting on sign-in**, only a fixed delay on failure, so both passwords must be long and random.

Changing `SESSION_SECRET` signs everyone out at once.

## 7. Build order

1. ~~Sign-in and the session boundary.~~ **Done.**
2. ~~A read-only ServiceNow client and an instance check.~~ **Done.**
3. ~~Stage 2 matching, and stages 0 and 3 recorded as a run.~~ **Done**, against the old instance.
4. Connect to the rebuilt instance (section 8), then re-count the numbers the public pages quote.
5. The first model-backed stage, reading an advisory, with its output stored for replay from the start. Measure its duration.
6. Outward through the flow in the order agreed in the statement document.

## 8. To connect a new instance

1. In Vercel, set `SERVICENOW_INSTANCE` to the bare host, for example `dev123456.service-now.com`, and `SERVICENOW_USER` and `SERVICENOW_PASSWORD` for the admin account. Redeploy, because functions read environment variables at deploy time.
2. Visit `/console.html`, sign in and press **Check the instance**. It lists anything not as `instance.md` describes.
3. Press **Match the worked advisory**, and re-read the numbers the public pages quote: the estate counts in `assets/js/customer-data.js` and on `network.html`, and the real Cisco scenario in `assets/js/workflow-data.js` and on `workflow.html`.
