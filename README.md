<div align="center">

# Baithak

### Wedding seating, without the family drama.

An exact seating optimiser for large Indian weddings. Give it a guest list, a room, and the
relationships nobody wants to explain twice — it returns a seating plan that respects every
hard rule and maximises the soft ones.

**400 guests · 40 tables · solved to optimality in under a second**

### [Open the live planner →](https://baithak-frontend.amplify.app/#planner)

[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev)
[![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white)](https://openjdk.org)
[![Spring Boot](https://img.shields.io/badge/Spring_Boot-4.2-6DB33F?logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![OR-Tools](https://img.shields.io/badge/OR--Tools-CP--SAT-4285F4?logo=google&logoColor=white)](https://developers.google.com/optimization)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Built for **Winter Hacks** by **WeMakeDevs**

</div>

<p align="center">
  <a href="docs/images/image.png"><img src="docs/images/image.png" alt="Baithak landing page — seating for 400 guests without the family drama" width="100%" /></a>
</p>

<p align="center"><sub>The landing page — or <a href="https://baithak-frontend.amplify.app/#planner">open the live planner</a>.</sub></p>

---

## Contents

- [The problem](#the-problem)
- [What Baithak does](#what-baithak-does)
- [How it works](#how-it-works)
- [The solver, technically](#the-solver-technically)
- [The mathematics](#the-mathematics)
- [Measured performance](#measured-performance)
- [The relationship map](#the-relationship-map)
- [The AI seating report](#the-ai-seating-report)
- [Tech stack](#tech-stack)
- [Run locally](#run-locally)
- [Guest CSV format](#guest-csv-format)
- [API reference](#api-reference)
- [Deployment](#deployment)
- [Repository map](#repository-map)
- [Design decisions and limits](#design-decisions-and-limits)
- [License](#license)

---

## The problem

Seating 400 wedding guests is not a spreadsheet task. It is a constrained combinatorial
optimisation problem wearing a family-politics costume.

Every rule a host carries in their head is a constraint:

| Rule | Type | Why it matters |
| --- | --- | --- |
| A table cannot hold more than 11 people | Hard | Fire code, crockery, physics |
| A wheelchair user needs an accessible table | Hard | Non-negotiable |
| Two relatives must never share a table | Hard | The whole point |
| A family of ten wants to sit together | Soft | The event's emotional core |
| A grandparent should avoid the drafty door | Soft | Comfort |
| A guest prefers the warm zone | Soft | Preference |

The naive search space is **40⁴⁰⁰ ≈ 10⁶⁴⁰** possible assignments — about 10⁵⁶⁰ times the
number of atoms in the observable universe. No heuristic that nudges guests around a grid
will reliably satisfy the hard rules, and none can tell you whether a better plan exists.

Baithak treats it as what it is: a **constraint satisfaction and optimisation problem**,
modelled in Google OR-Tools CP-SAT and solved to proven optimality.

---

## What Baithak does

- **Loads guests from CSV** or the bundled 400-guest demo, with a preview before applying.
- **Configures the room** by table count, seats per table, and accessible tables.
- **Solves the full constraint set** — capacity, wheelchair access, avoid pairs,
  must-sit pairs, zone preferences, and avoid-zone preferences.
- **Visualises the result** as an interactive relationship map where table colours show
  assignments and edges show relationship rules.
- **Handles the late arrival** — add one guest or change one rule, then see exactly who moved.
- **Writes a host-readable report** grounded in the solver's actual output, via Sarvam AI.
- **Saves and shares** a plan through an 8-character link.

### See it in action

<table>
  <tr>
    <td width="50%"><a href="docs/images/image%20copy.png"><img src="docs/images/image%20copy.png" alt="Baithak planner showing the guest list and seating rules panels" /></a></td>
    <td width="50%"><a href="docs/images/image%20copy%202.png"><img src="docs/images/image%20copy%202.png" alt="Baithak relationship map showing 400 guests across 40 tables" /></a></td>
  </tr>
  <tr>
    <td align="center"><sub>Bring the guest list and relationship rules.</sub></td>
    <td align="center"><sub>Solve, then explore the 400-guest relationship map.</sub></td>
  </tr>
</table>

<p align="center"><sub>Click either screenshot to open it full size.</sub></p>

### Constraint behaviour, stated plainly

The solver enforces capacity, accessible placement, and avoid pairs as **hard constraints**.
Must-sit pairs are attempted as hard constraints first. If the room makes that impossible,
the model relaxes them to soft constraints and finds the arrangement that satisfies the
largest number of pairs, then honours the most avoided zones, then the most zone preferences.
It never silently violates a hard rule: an infeasible room returns HTTP `422` with an
explanation, not a wrong plan.

---

## How it works

```mermaid
flowchart LR
    CSV["CSV guest list"] --> PL["React planner"]
    DEMO["400-guest demo"] --> PL
    PL -->|"POST /solve"| API["Spring Boot API"]
    API --> VAL["Validate and normalise"]
    VAL --> CP["OR-Tools CP-SAT"]
    CP -->|"assignment"| API
    API -->|"guest to table"| PL
    PL --> MAP["d3-force relationship map"]
    PL -->|"POST /resolve"| API
    API -->|"diff: who moved"| PL
    API -->|"POST /plans"| DB[("Supabase Postgres")]
    DB -->|"GET /plans/:id"| SHARE["Shared plan link"]
    API -->|"POST /seating-report"| LLM["Sarvam AI"]
    LLM -->|"plain-text report"| PL
```

The frontend is a Vite + React single-page app. It sends the entire guest list and table plan
with each solve request, so the API keeps no database record of an in-progress plan — the
only persisted state is a saved snapshot in Supabase. Guest and table endpoints back a small
in-memory repository used for demo and testing.

### Request lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant P as React planner
    participant A as Spring Boot
    participant S as CP-SAT

    P->>A: POST /solve { guests, tables, constraints }
    A->>A: validate IDs, dedupe pairs, detect contradictions
    A->>A: restrict wheelchair guests to accessible table domains
    A->>S: Phase 1 — must-sit pairs as equalities
    alt feasible
        S-->>A: optimal assignment
    else infeasible
        A->>S: Phase 2 — must-sit pairs as soft rewards
        S-->>A: best achievable assignment
    end
    A-->>P: guest → table assignments
    P->>P: render map + table-by-table list
```

---

## The solver, technically

The core is `SeatingSolverService`, a single Spring service that compiles a seating request
into a CP-SAT model and maps the solution back to domain IDs.

### 1. Normalisation and validation

Before a single variable is created:

- Guest and table IDs must be non-empty and unique.
- Every relationship ID must resolve to a guest in the request.
- A pair listed as both `avoid` and `mustSitWith` is rejected as contradictory.
- Relationship pairs are canonicalised (`min(i, j)`, `max(i, j)`) and deduplicated in a
  `LinkedHashSet`, so a mutual `avoid` is one constraint, not two.
- A wheelchair guest with no accessible table in the room fails immediately with a precise
  message instead of an opaque "infeasible".
- Objective weights are bounded to `[0, 1_000_000]` to keep the integer model well-scaled.

This is deliberate: most real seating failures are data errors, and the API should name them.

### 2. Decision variables

For `N` guests and `T` tables:

| Variable | Domain | Meaning |
| --- | --- | --- |
| `x[i][t]` | Boolean | Guest `i` sits at table `t` |
| `y[i]` | Integer | Table index of guest `i` |
| `u[t]` | Boolean | Table `t` is occupied |
| `s[p]` | Boolean | Must-sit pair `p` is together (fallback model only) |

The model uses **both** a boolean matrix and an integer table index. The matrix makes
capacity and zone sums linear; the integer index makes inequality constraints (`avoid`,
`must sit`) one-line relations. They are tied together by

```
y[i] = Σₜ t · x[i][t]
```

This is the key modelling decision: relationships become `y[i] ≠ y[j]` or `y[i] = y[j]`,
which propagate far better than pairwise boolean reifications.

### 3. Hard constraints

```
Σₜ x[i][t] = 1                    for every guest i        (exactly one table)
Σᵢ x[i][t] ≤ capacity[t]          for every table t        (capacity)
x[i][t] = 0                       if i needs access and t is not accessible
y[i] ≠ y[j]                       for every avoid pair (i, j)
x[i][t] ≤ u[t],  Σᵢ x[i][t] ≥ u[t]                         (table occupancy)
```

Wheelchair access is enforced twice: the integer domain of `y[i]` is constructed from only
the allowed tables, and the forbidden booleans are fixed to zero. Domain restriction prunes
the search before it begins — for the demo, 40 wheelchair guests are confined to 6 tables.

### 4. Two-phase must-sit handling

Must-sit pairs are the most important soft requirement, so they get a lexicographic
treatment rather than a plain weight:

1. **Phase 1 (hard):** add `y[i] = y[j]` for every must-sit pair. If the room admits a plan
   where every pair is together, this is the plan.
2. **Phase 2 (fallback):** only if Phase 1 is infeasible, reify each pair into `s[p]` with
   `onlyEnforceIf`, and reward satisfied pairs. The solver now maximises how many pairs it
   can keep together instead of failing outright.

The fallback is logged (`must_sit_group_fallback`) so operators can see that the room, not
the software, forced a compromise.

### 5. Symmetry breaking

Identical tables are interchangeable. If all 40 tables were identical, every plan would have
`40!` equivalent relabellings — a catastrophic symmetry for a search algorithm.

For each group of tables sharing `(capacity, zoneTag)`, the model adds an occupancy chain:

```
occupants(t₀) ≥ occupants(t₁) ≥ occupants(t₂) ≥ …
```

This removes the factorial symmetry and has a useful side effect: unconstrained guests
consolidate into the lowest-indexed tables instead of scattering one-per-table. A test
asserts that 24 unconstrained guests across 40 tables use exactly **3** tables.

Symmetry breaking is skipped on a re-solve, because it would fight the stability objective.

### 6. Re-solving with minimal disturbance

`POST /resolve` merges one added or updated guest into the previous plan and re-solves with
two additions:

- **Hints:** `model.addHint(y[i], previousTable)` for every guest whose old table is still
  allowed. Hints steer the search without forbidding alternatives.
- **Move penalty:** a `moved[i]` boolean per guest, reified against the previous table, added
  to the objective with a negative weight.

The penalty is computed from the ceiling of all soft rewards:

```
w_move = (10·|M| + 3·|Z| + 10·|A|) · (T + 1) + T + 1
```

which is larger than the full soft ceiling in the normal path, where must-sit pairs are
already hard constraints. One relocation therefore costs more than every zone or avoid-zone
gain combined: **stability outranks optimisation**. The response returns `moved`, the diff of
guest → old table → new table, and the UI badges exactly those guests.

### 7. Search configuration

| Parameter | Value | Rationale |
| --- | --- | --- |
| Time limit | 25 s | Hard ceiling so the API cannot hang |
| Search workers | `min(8, CPU cores)` | Portfolio search, parallel |
| Random seed | 42 | Reproducible runs |
| Status handling | `OPTIMAL` / `FEASIBLE` accepted | `INFEASIBLE` → 422, timeout → 503 |

A `FEASIBLE` result is accepted because a good plan delivered on time beats a perfect plan
delivered after the wedding.

---

## The mathematics

### Formal model

Let `G` be the guest set, `T` the tables, `cₜ` the capacity of table `t`, `τₜ` its zone tag,
and `A`, `M` the avoid and must-sit pair sets.

$$
\begin{aligned}
\text{maximise}\quad
& 10\,(N+1)(T+1)\sum_{(i,j)\in M} s_{ij}
\;+\; 3\,(T+1)\sum_{i\in G} z_i
\;+\; 10\,(T+1)\sum_{i\in G} a_i \\[4pt]
& -\; w_{\text{move}}\sum_{i\in G} m_i \\[8pt]
\text{subject to}\quad
& \sum_{t\in T} x_{it} = 1 && \forall i \in G \\
& \sum_{i\in G} x_{it} \le c_t && \forall t \in T \\
& y_i = \sum_{t\in T} t\,x_{it} && \forall i \in G \\
& x_{it} = 0 && \forall i \text{ needing access},\ \tau_t \ne \text{accessible} \\
& y_i \ne y_j && \forall (i,j) \in A \\
& y_i = y_j && \forall (i,j) \in M \quad \text{(Phase 1)} \\
& x_{it},\, s_{ij},\, z_i,\, a_i,\, m_i \in \{0,1\}, \quad y_i \in \{0,\dots,T-1\}
\end{aligned}
$$

Where `zᵢ = [τ(yᵢ) = πᵢ]` is a satisfied zone preference, `aᵢ = [τ(yᵢ) ≠ αᵢ]` is an avoided
zone, `sᵢⱼ = [yᵢ = yⱼ]` is a kept-together pair, and `mᵢ = [yᵢ ≠ yᵢᵒˡᵈ]` is a relocated guest.

The must-sit term appears only in the fallback model; in the primary model the pair is the
hard equality `yᵢ = yⱼ`, and the reward is omitted.

### Why those weights

The weights encode a **lexicographic hierarchy** as a single integer objective, which CP-SAT
maximises exactly:

| Priority | Term | Weight (defaults) | Guarantee |
| --- | --- | --- | --- |
| 1 | Hard constraints | — | Feasibility, never traded |
| 2 | Must-sit pairs | `10·(N+1)·(T+1)` per pair | One pair outweighs every zone preference in the room |
| 3 | Avoid-zone | `10·(T+1)` per guest | Outranks a positive zone preference |
| 4 | Zone preference | `3·(T+1)` per guest | Tie-breaker among feasible plans |
| 5 | Stability (resolve) | `w_move` per guest | One move outweighs the zone and avoid-zone ceiling |

The `(N+1)` factor makes must-sit lexicographically dominant over per-guest comfort. With
`N` guests, the entire zone-preference ceiling is `3N(T+1)`, so

```
10·(N+1)·(T+1)  >  3·N·(T+1)     one pair beats all zone preferences
10·(N+1)·(T+1)  >  10·(T+1)      one pair beats any single avoid-zone term
```

The `(T+1)` factor keeps each tier strictly separated in integer arithmetic regardless of
how many tables the room has. Avoid-zone uses `max(zoneWeight, mustSitWeight) = 10`, encoding
the judgement that *not* putting a guest somewhere they explicitly rejected matters more
than putting them somewhere they like.

### Complexity

The problem is NP-hard: it contains graph colouring (avoid pairs) and bin packing (capacity)
as special cases. The demo instance has:

| Quantity | Value |
| --- | --- |
| Guests `N` | 400 |
| Tables `T` | 40 |
| Seats | 440 (40 × 11) |
| Boolean variables | ~16,000 |
| Integer variables | 400 |
| Hard constraints | ~17,000 |
| Raw search space | `40⁴⁰⁰ ≈ 10⁶⁴⁰` |

CP-SAT closes that gap with finite-domain propagation, clause learning, LP relaxation,
conflict-driven branching, and a portfolio of parallel search workers. The result is not a
heuristic guess — when it reports `OPTIMAL`, no better plan exists under the stated weights.

---

## Measured performance

From the bundled test suite (`SeatingSolverServiceScaleTest`, `SeatingSolverServiceTest`),
on a local development machine. The 400-guest case is the synthetic benchmark instance used
by the scale test:

| Scenario | Result | Time |
| --- | --- | --- |
| 400 guests, 40 tables, full rule set | `OPTIMAL` | **908 ms** |
| 401 guests after a late addition (resolve) | `OPTIMAL`, 1 guest moved | **733 ms** |
| 24 guests, 40 tables, unconstrained | `OPTIMAL`, consolidated to 3 tables | 44 ms |
| 20 guests, 4 tables, mixed hard rules | `OPTIMAL` | 4 ms |

The 400-guest instance is not merely feasible — it is proven optimal for the configured
objective. Re-solving after a late arrival moves a single guest, because the stability
penalty dominates every preference the solver could gain by reshuffling the room.

---

## The relationship map

The map is the part hosts actually read, so it is built as a force-directed layout with
table cards as gravity wells.

- **SVG + `d3-force`**, not Canvas or WebGL — 400 nodes stay inspectable, focusable, and
  accessible (`role="img"`, `tabIndex`, keyboard pinning with Enter/Space/Escape).
- **Table cards** are laid out on a responsive grid; card width, column count, and slot grid
  derive from the viewport via a `ResizeObserver`.
- **New nodes** start on a golden-angle spiral (`θ = π(3 − √5) ≈ 2.399963`), the standard
  low-discrepancy seeding that avoids clumping before the simulation settles.
- **Three forces** do the work: `forceX`/`forceY` pull each guest toward their table card's
  centre, `forceCollide` keeps dots apart, and `forceLink` pulls related guests together —
  with table-scoped strength so a relationship across tables is a weak suggestion, not a
  violation of the assignment.
- **Bounds clamping** keeps every dot inside its own table card, so the visual cannot lie
  about the seating plan.
- **Resolve mode** pins unmoved guests (`fx`/`fy` fixed) and frees only the guests who
  actually moved, so the animation shows precisely the change the solver made.
- **Performance:** an O(n²) separation pass runs per tick with a single pass above 150 nodes,
  positions are captured into plain objects, and reduced-motion users get 140 synchronous
  ticks and a single render instead of an animation.

Edges are canonicalised undirected pairs. A solid mint edge is a must-sit pair, a dashed
salmon edge is an avoid pair, and two guests at the same table get a straight line while
cross-table relationships bend into a quadratic Bézier.

<p align="center">
  <img src="docs/images/relationship-map-24.png" alt="Baithak relationship map for 24 guests across three tables" width="100%" />
</p>

<p align="center"><sub>A smaller plan, same engine — table cards, guest initials, and relationship edges.</sub></p>

---

## The AI seating report

The report is intentionally **grounded, not generative guesswork**. Before the model is
called, `SeatingReportService` computes a deterministic `ReportData` payload:

- every guest's final table, the table's zone, occupancy, and free seats;
- every constraint outcome, evaluated against the real assignment (`satisfied: true/false`);
- the exact `moved` diff for a re-solve;
- per-table membership and the constraints that touch it.

The system prompt instructs the model to treat that JSON as data, use only supplied facts,
never invent relationships from surnames, and describe unsatisfied preferences honestly
rather than rationalising them. Provider failures are mapped to honest HTTP semantics
(`401/403` → key problem, `429` → rate limited, `length` → truncated report), and the
provider completion ID is returned in `X-Sarvam-Completion-Id` for traceability.

Reports are optional. Solving, mapping, and sharing all work without a Sarvam key.

---

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19.3, Vite 5.4, Motion 15, `d3-force` 3 |
| Visual layer | Three.js 0.187 with React Three Fiber 9 and drei 10 (lazy, decorative only) |
| Backend | Java 21, Spring Boot 4.2, Spring MVC |
| Constraint solving | Google OR-Tools CP-SAT 9.12 |
| AI report | Spring AI 2.1 with Sarvam AI's OpenAI-compatible endpoint (`sarvam-105b`) |
| Saved plans | Supabase Postgres over the REST API |
| Backend hosting | Docker Compose on AWS EC2, Caddy for automatic HTTPS |
| Frontend hosting | AWS Amplify |

---

## Run locally

> Prefer to skip setup? Open the [live planner](https://baithak-frontend.amplify.app/#planner) —
> no install needed.

### Prerequisites

- Java 21+
- Node.js 18+ and npm
- A Supabase project (only for saving and sharing plans)
- A Sarvam API key (only for AI reports)

### 1. Configure the backend

Create `backend/secrets.properties`:

```properties
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-server-side-key
SARVAM_API_KEY=your-sarvam-api-key
```

Run [`backend/supabase-schema.sql`](backend/supabase-schema.sql) in the Supabase SQL editor to
create the `saved_plans` table. Keep `secrets.properties` private; it is git-ignored.

Start the API:

```sh
cd backend
./mvnw spring-boot:run
```

The API listens on `http://localhost:8085`.

### 2. Start the frontend

```sh
cd frontend
npm install
npm run dev
```

Open the Vite URL (usually `http://localhost:5173`). To point the app at another API, set
`VITE_API_BASE_URL` before starting or building.

### 3. Try the 400-guest plan

Click **Load 400-guest demo**, then **Build seating plan**. This loads
[`frontend/public/guests_400.csv`](frontend/public/guests_400.csv) and configures 40 tables,
11 seats each, 6 accessible.

### 4. Run the tests

```sh
cd backend
./mvnw test
```

43 tests cover the solver, validation, controllers, report service, and the 400-guest
re-solve scenario.

---

## Guest CSV format

```csv
id,name,household,wheelchairAccess,mustSitWith,avoid,avoidZone
guest-1,Asha Mehta,Mehta family,false,guest-2,,
guest-2,Rohan Mehta,Mehta family,true,,guest-3,near-door
```

| Column | Required | Notes |
| --- | --- | --- |
| `id` | Recommended | Auto-generated from the name if missing; must be unique |
| `name` | Yes | Rows with an empty name are skipped |
| `household` | No | Free-text group label shown in the UI |
| `wheelchairAccess` | No | `true`/`yes`/`1`/`y` |
| `mustSitWith` | No | Guest IDs separated by `;` or `\|` |
| `avoid` | No | Guest IDs separated by `;` or `\|` |
| `avoidZone` | No | A zone tag the guest should avoid |

The parser handles quoted fields, escaped quotes, CRLF, UTF-8 BOM, and normalised headers
(`wheelchairAccess`, `wheelchair_access`, and `Wheelchair Access` all work). A preview table
is shown before the list is applied.

### The bundled demo dataset

| Metric | Value |
| --- | --- |
| Guests | 400 |
| Households | 40 (10 guests each) |
| Wheelchair guests | 40 |
| Must-sit pairs | 100 (all within a household) |
| Avoid pairs | 12 (all across households) |
| Avoid-zone preferences | 30 (15 `near-door`, 15 `warm`) |
| Room | 40 tables × 11 seats, 6 accessible |
| Zones generated | 6 accessible, 17 warm, 17 near-door |

The structure is deliberate: ten-person households fit inside eleven-seat tables, so a plan
exists where every family is together, while the twelve cross-household avoid pairs force
genuine separation work.

---

## API reference

Base URL: `http://localhost:8085`

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/solve` | Solve a guest list and table plan |
| `POST` | `/resolve` | Re-solve after one guest or rule change, return who moved |
| `POST` | `/plans` | Save a solved plan, return an 8-character share ID |
| `GET` | `/plans/{planId}` | Load a shared plan |
| `POST` | `/seating-report` | Generate a plain-text AI seating report |
| `GET`, `POST` | `/guests` | In-memory guest repository |
| `GET`, `POST` | `/tables` | In-memory table repository |

### Solve

```http
POST /solve
Content-Type: application/json

{
  "guests": [
    { "id": "g1", "name": "Asha Mehta", "household": "Mehta family",
      "wheelchairAccess": false, "mustSitWith": ["g2"], "avoid": [],
      "avoidZone": null },
    { "id": "g2", "name": "Rohan Mehta", "household": "Mehta family",
      "wheelchairAccess": true, "mustSitWith": [], "avoid": [],
      "avoidZone": null }
  ],
  "tables": [
    { "id": "table-01", "capacity": 11, "zoneTag": "wheelchair-accessible" },
    { "id": "table-02", "capacity": 11, "zoneTag": "warm" }
  ],
  "constraints": {
    "mustSitWithWeight": 10,
    "zonePreferenceWeight": 3,
    "zoneTagPreferences": { "g1": "wheelchair-accessible" }
  }
}
```

```json
[
  { "guestId": "g1", "tableId": "table-01" },
  { "guestId": "g2", "tableId": "table-01" }
]
```

### Resolve

```json
{
  "currentAssignment": [ { "guestId": "g1", "tableId": "table-01" } ],
  "guest": { "id": "g2", "name": "Rohan Mehta", "wheelchairAccess": true,
             "mustSitWith": ["g1"], "avoid": [] },
  "plan": {
    "guests": [ { "id": "g1", "name": "Asha Mehta", "wheelchairAccess": false,
                  "mustSitWith": [], "avoid": [] } ],
    "tables": [ { "id": "table-01", "capacity": 11, "zoneTag": "wheelchair-accessible" } ],
    "constraints": { "mustSitWithWeight": 10, "zonePreferenceWeight": 3,
                     "zoneTagPreferences": {} }
  }
}
```

```json
{
  "assignment": [ { "guestId": "g1", "tableId": "table-01" },
                  { "guestId": "g2", "tableId": "table-01" } ],
  "moved": []
}
```

### Error semantics

Errors use RFC 9457 `ProblemDetail` with a stable status mapping:

| Status | Meaning |
| --- | --- |
| `400` | Malformed request, unknown relationship ID, contradictory rules |
| `409` | Resolve requested before any successful solve |
| `422` | No assignment satisfies the hard constraints |
| `502` | Sarvam returned an error or an empty report |
| `503` | Solver timeout, Supabase unavailable, or Sarvam not configured |

---

## Deployment

```mermaid
flowchart LR
    U["Browser"] -->|HTTPS| AMP["AWS Amplify<br/>React build"]
    AMP -->|"HTTPS API calls"| CADDY["Caddy<br/>auto TLS"]
    CADDY -->|"private network :8085"| BE["Spring Boot<br/>Docker container"]
    BE --> SB[("Supabase")]
    BE --> SV["Sarvam AI"]
```

The backend runs as a standard Spring Boot container on EC2 behind Caddy, which obtains and
renews HTTPS certificates automatically. Port 8085 is never exposed publicly; only 80 and 443
are open. Saved plans live in Supabase, and the frontend stays on Amplify.

Follow the [EC2 deployment guide](deploy/ec2/README.md) to provision the instance, configure
DNS, set secrets, and connect Amplify.

| Setting | Where | Value |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Amplify build env | Your HTTPS API hostname, no trailing slash |
| `API_DOMAIN` | `deploy/ec2/.env` | DNS name pointing at the Elastic IP |
| `FRONTEND_ORIGIN` | `deploy/ec2/.env` | Exact Amplify origin, for CORS |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | `deploy/ec2/.env` | Server-side only |
| `SARVAM_API_KEY` | `deploy/ec2/.env` | Optional |

The live frontend is at
[baithak-frontend.amplify.app/#planner](https://baithak-frontend.amplify.app/#planner).

---

## Repository map

```text
.
├── backend/
│   ├── src/main/java/com/example/backend/
│   │   ├── service/SeatingSolverService.java   # CP-SAT model, two-phase solve, resolve
│   │   ├── service/SeatingReportService.java   # deterministic grounding + Sarvam call
│   │   ├── repository/PlanRepository.java      # Supabase REST, share IDs, size cap
│   │   ├── controller/                         # REST endpoints + ProblemDetail mapping
│   │   ├── model/                              # Guest, Table, Assignment, SolveConstraints
│   │   └── config/WebConfig.java               # CORS allowlist
│   ├── src/test/java/                          # 43 solver, validation, API and report tests
│   ├── supabase-schema.sql                     # saved_plans table
│   └── Dockerfile                              # Java 21 multi-stage build
├── frontend/
│   ├── public/guests_400.csv                   # bundled 400-guest demo
│   └── src/
│       ├── main.jsx                            # planner shell, CSV parser, API calls
│       ├── ForceGraph.jsx                      # d3-force relationship map
│       ├── ThreeBackground.jsx                 # decorative WebGL layer (lazy)
│       ├── LandingPage.jsx                     # landing page and solve demo
│       ├── SeatingReport.jsx                   # AI report panel
│       ├── SaveShare.jsx                       # save and share link
│       └── SharedPlanner.jsx                   # loads /plan/:id
├── deploy/ec2/                                 # Compose, Caddyfile, env template, guide
└── docs/images/                                # Landing page, planner, and map screenshots
```

---

## Design decisions and limits

**Why CP-SAT, not a greedy heuristic?** Because the value is in the guarantee. A greedy
placement can satisfy most pairs most of the time, but it cannot tell a host "this is the
best possible plan for your rules", and it fails badly on avoid-pair chains. CP-SAT either
proves optimality or reports infeasibility with a bounded time budget.

**Why an integer table index alongside the boolean matrix?** Relationships are equality and
inequality constraints. Encoding them on `y[i]` produces two constraints per pair instead of
a quadratic reification per pair, which matters at 400 guests.

**Why keep the solver stateless per request?** Horizontal scaling is simpler and the
frontend already owns the plan. `/resolve` takes the current assignment explicitly rather
than relying on server memory, with an in-memory fallback for convenience.

**Why is the LLM only writing prose?** Constraint outcomes are computed deterministically
before the call. The model narrates; it never decides who sits where. That keeps the report
auditable and stops it from inventing relationships.

**Known limits**

- No authentication: a share link is a capability URL. IDs are 8 characters from a 62-symbol
  alphabet (`62⁸ ≈ 2.2 × 10¹⁴`), and saved payloads are capped at 390 KiB.
- One event per plan; multi-event support (mehndi, sangeet) is out of scope.
- Seating is table-level, not seat-level. Individual chairs at a table are not modelled.
- The frontend has no automated test suite; solver and API behaviour are covered in the backend.
- A `FEASIBLE` result means the time budget expired before optimality was proven. The plan is
  still valid, just not certified best.

---

## License

Baithak is available under the [MIT License](LICENSE).

---

<div align="center"><sub>Made for people, tables, and the delicate art of keeping everyone happy.</sub></div>
