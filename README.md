# Netwik website

A personal project that shows what AI agents can do in network services (incident, change, capacity, release, availability, problem and knowledge management across LAN, WAN, wireless and DDI), and what those agents have to be built on: context, foundation and autonomy.

The public pages are plain HTML, CSS and vanilla JavaScript, with no build step. Fonts load from Google Fonts. A signed-in agent console sits alongside them, with server-side functions under `api/` that read a ServiceNow instance and call the Claude API.

## Pages

| File | Page |
| --- | --- |
| `index.html` | Home: the animated incident flow, then the use case catalogue with coverage map and filters (supports `?process=Change&domain=WAN`) |
| `use-case.html` | Use case walkthrough, built from the data for `?id=...` |
| `built-on.html` | What agents are built on: context, foundation and autonomy |
| `workflow.html` | An interactive run of the zero-day vulnerability flow, with the visitor making each human decision |
| `customer.html`, `network.html` | The made-up customer, Veridian Life Sciences, and its network |
| `console.html` | The agent console. Anyone can read it; running anything needs a sign-in |
| `use-cases.html`, `incident-agent.html` | Redirects from the old addresses |

Shared code lives in `assets/`:

- `assets/css/site.css`: colours, animations and component styles
- `assets/js/site.js`: the drifting glyph margins, the "illustrative run" panel and the tick loop
- `assets/js/data.js`: every use case, for both the catalogue and the walkthrough page
- `assets/js/workflow-data.js`, `assets/js/customer-data.js`: the data behind the workflow, customer and network pages
- one script per page: `use-cases.js`, `use-case.js`, `built-on.js`, `workflow.js`, `customer.js`, `network.js`, `console.js`

All animation stops when the visitor has "reduce motion" turned on.

## Add a use case walkthrough

Everything is in `assets/js/data.js`. A use case without a `detail` object shows on the home page as "Coming soon". To give it a walkthrough, add an `id` and a `detail` object, copying the shape of an existing one:

- `summary`, and five `steps` for the run panel (the fifth is the step that waits for a person)
- `ticketLabel` and `ticket`: the line typed at the bottom of the run panel
- `today` and `withAgent`: the before and after lists
- `output`: the sample output
- `context`, `tools` (shown as "for example") and `alone` / `approval` / `never`: the three things the agent is built on

No HTML changes are needed.

## The console and the ServiceNow instance

The instance is built by a separate loader project. `docs/instance.md` describes what it holds. The website only reads it, and writes agent runs to seven flow tables. `docs/platform-architecture.md` covers the design, the six functions and how to connect a new instance. `.env.example` lists the environment variables, which are set in Vercel.

## Run locally

For the public pages, open `index.html` in a browser, or serve the folder:

```bash
python -m http.server 8000
```

Then visit http://localhost:8000. The console needs its functions, so run it with `vercel dev` and a `.env.local`.

## Publish

The site is deployed on Vercel from the repository root and served at [netwik.co](https://netwik.co). A push to the default branch publishes it.
