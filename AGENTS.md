# Baithak Project Brief

## Project

Baithak is an AI seating solver for a 400-guest Indian wedding, built for a 2-day AWS hackathon (Winter Hacks, WeMakeDevs).

Judging criteria: idea/impact, built on AWS, design/usability, working execution, and a 3-minute demo video.

## Stack

- React (Vite) frontend
- Java Spring Boot backend
- Google OR-Tools (CP-SAT) for the solver
- Spring AI with the Bedrock Converse starter for the stretch AI feature
- Deploy target: AWS Lightsail containers, not Lambda, because Spring Boot cold starts are too slow for Lambda

## Domain Model

- **Guest:** `id`, `name`, `household`, `wheelchairAccess` (boolean), `mustSitWith` (list of guest IDs), `avoid` (list of guest IDs), optional `avoidZone` (zone tag the guest should avoid)
- **Table:** `id`, `capacity`, `zoneTag` (for example: `near-door`, `warm`, `wheelchair-accessible`)
- **Assignment:** `guestId` → `tableId`

## Seating Constraints

### Hard constraints

- Never exceed a table's capacity.
- Guests requiring wheelchair access may only be assigned to wheelchair-accessible tables.
- Pairs listed in `avoid` may never share a table.

### Soft constraints

Maximize satisfaction of:

- `mustSitWith` pairs sharing a table
- Zone-tag preferences
- Guest-level avoid-zone preferences

## Non-goals

Do not build the following unless explicitly asked later:

- Persistent database (in-memory/JSON storage only)
- Authentication or login
- Support for multiple events (mehndi/sangeet)
- Drag-and-drop manual seat editing
- Guest-facing RSVP portal

## Task Workflow

The user will provide one scoped task at a time. Complete only that task, then stop and report what was built and how to test it. Do not continue to the next feature independently.
