<div align="center">

# Baithak

### Wedding seating, without the family drama.

An AI-assisted seating planner that turns guest lists and complicated relationship rules into a clear, shareable seating plan.

**Built for Winter Hacks by WeMakeDevs** · **400-guest demo included** · **Java + React + OR-Tools**

</div>

<p align="center">
  <img src="docs/images/relationship-map-400.png" alt="Baithak seating relationship map showing the 400-guest wedding demo arranged at tables" width="100%" />
</p>

<p align="center"><sub>Explore the seating map: table colours show assignments, and highlighted links reveal guest relationships.</sub></p>

---

## Why Baithak?

Planning a large wedding seating chart is a people problem disguised as a spreadsheet. Guests have to sit with family, stay apart from old rivals, receive accessible seating, and still fit within table capacities.

Baithak lets an event planner bring those rules together in one place. Its constraint solver searches for a feasible arrangement, while the interactive map makes the result easier to inspect and share.

## See it in action

<table>
  <tr>
    <td width="50%"><img src="docs/images/relationship-map-24.png" alt="Relationship map for 24 guests across three tables" /></td>
    <td width="50%"><img src="docs/images/relationship-map-400.png" alt="Relationship map for a large 400-guest wedding plan" /></td>
  </tr>
  <tr>
    <td align="center"><sub>A focused view for a small guest list</sub></td>
    <td align="center"><sub>A dense seating map for the included 400-guest demo</sub></td>
  </tr>
</table>

## What you can do

- **Load guests from CSV** or click **Load 400-guest demo** to explore the app without bringing your own data.
- **Set room capacity** by choosing the number of tables, seats per table, and wheelchair-accessible tables.
- **Solve seating constraints** with Google OR-Tools CP-SAT: table capacity, wheelchair access, avoid pairs, must-sit-together pairs, zone preferences, and avoid-zone preferences.
- **Inspect the relationship map.** Hover, focus, or tap a guest to trace their table and relationship rules. Guest initials stay visible on large maps.
- **Resolve a late change** and review which guests moved after adding a guest or updating a seating requirement.
- **Generate an AI seating report** with Sarvam AI.
- **Save and share a plan** through a short link backed by Supabase.
- **Start at a welcoming landing page** before entering the planner.

### Constraint behavior

The solver enforces table capacity, wheelchair-accessible placement, and avoid pairs as hard rules. Must-sit-together pairs are attempted together first; if the room’s hard constraints make that impossible, the solver finds a feasible arrangement that satisfies as many soft preferences as possible. Add enough accessible capacity when wheelchair guests need to sit with non-wheelchair companions.

## How it works

```mermaid
flowchart LR
    P[React planner] -->|CSV guest list and table plan| API[Spring Boot API]
    API --> SOLVER[Google OR-Tools CP-SAT]
    API -->|Save or load shared plan| DB[(Supabase Postgres)]
    API -->|Generate seating report| AI[Sarvam AI]
    SOLVER -->|Assignments and seating rules| P
    DB -->|Share link| P
```

The frontend is a Vite React app hosted on AWS Amplify. The backend exposes Spring MVC endpoints and runs the OR-Tools solver. Supabase stores saved plan snapshots, while Sarvam AI generates optional written reports. For AWS hosting, the backend runs as a Docker container on EC2, with Caddy providing HTTPS.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19, Vite, Motion, D3 Force, Three.js |
| Backend | Java 21, Spring Boot 4, Spring MVC |
| Constraint solving | Google OR-Tools CP-SAT |
| AI report | Spring AI with Sarvam AI’s OpenAI-compatible API |
| Saved plans | Supabase Postgres via the Supabase REST API |
| Backend deployment | Docker Compose on AWS EC2, Caddy HTTPS reverse proxy |

## Run locally

### Prerequisites

- Java 21 or newer
- Node.js and npm
- A Supabase project for saving and loading shared plans
- A Sarvam API key for AI seating reports (optional for solving)

### 1. Configure the backend

Create `backend/secrets.properties` and add your backend-only credentials:

```properties
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-server-side-key
SARVAM_API_KEY=your-sarvam-api-key
```

Run the SQL in [`backend/supabase-schema.sql`](backend/supabase-schema.sql) from the Supabase SQL Editor to create the `saved_plans` table. Keep `secrets.properties` private; it is ignored by Git.

Start Spring Boot from the repository root:

```sh
cd backend
./mvnw spring-boot:run
```

The local API runs at `http://localhost:8085`.

### 2. Start the frontend

In another terminal, from the repository root:

```sh
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in your terminal, usually `http://localhost:5173`. The frontend uses `http://localhost:8085` by default. To point it at another backend, set `VITE_API_BASE_URL` before starting or building the frontend.

### Try the included 400-guest plan

Open the planner and click **Load 400-guest demo**. This loads [`frontend/public/guests_400.csv`](frontend/public/guests_400.csv), fills the guest preview, and selects a 40-table room with 11 seats per table and 6 accessible tables. Click **Build seating plan** to run the solver.

## Guest CSV format

The CSV header is:

```csv
id,name,household,wheelchairAccess,mustSitWith,avoid,avoidZone
guest-1,Asha Mehta,Mehta family,false,guest-2,,
guest-2,Rohan Mehta,Mehta family,true,,guest-3,near-door
```

- `id` and `name` identify each guest.
- `household` is an optional family or group label.
- `wheelchairAccess` is `true` or `false`.
- `mustSitWith` and `avoid` accept guest IDs separated by semicolons or vertical bars (`|`).
- `avoidZone` optionally names a zone the guest should avoid.

CSV values containing commas should be wrapped in double quotes. The app includes a preview before applying the guest list.

## API overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/solve` | Solve a guest list and table plan |
| `POST` | `/resolve` | Re-solve after one guest or rule change |
| `POST` | `/plans` | Save a solved plan and return its share ID |
| `GET` | `/plans/{planId}` | Load a shared seating plan |
| `POST` | `/seating-report` | Generate an AI seating report |
| `GET`, `POST` | `/guests` | Read or add guests to the in-memory repository |
| `GET`, `POST` | `/tables` | Read or add tables to the in-memory repository |

The planner sends the guest list and table plan in its solve request. Guest and table endpoints use in-memory storage; saved and shared plan snapshots use Supabase.

## Deploy backend to AWS EC2

The backend runs as a standard Spring Boot web application inside Docker on an EC2 instance. The deployment includes Caddy for automatic HTTPS and keeps the Java API port private. Follow the [EC2 deployment guide](deploy/ec2/README.md) to create the instance, configure DNS and secrets, start the containers, and connect the Amplify frontend.

The current frontend is [hosted on Amplify](https://zk2fp5sbbh--baithak-frontend.amplify.app/). After deploying the API, set the Amplify build variable `VITE_API_BASE_URL` to your HTTPS API hostname and rebuild the frontend. Set `FRONTEND_ORIGIN` in `deploy/ec2/.env` to the Amplify origin so browser requests pass the backend CORS policy.

## Repository map

```text
.
├── backend/
│   ├── src/main/java/          # Spring controllers, solver, Supabase repository
│   ├── src/main/resources/     # Spring configuration
│   ├── supabase-schema.sql     # Saved-plan table schema
│   └── Dockerfile              # Java 21 backend container image
├── deploy/ec2/
│   ├── compose.yaml            # Backend and Caddy services
│   ├── Caddyfile               # HTTPS reverse proxy configuration
│   ├── .env.example            # EC2 deployment environment template
│   └── README.md               # EC2 deployment walkthrough
├── docs/images/                # README screenshots
└── frontend/
    ├── public/guests_400.csv   # Built-in demo guest list
    └── src/                    # React planner, landing page and seating map
```

## License

Baithak is available under the [MIT License](LICENSE).

---

<div align="center"><sub>Made for people, tables, and the delicate art of keeping everyone happy.</sub></div>
