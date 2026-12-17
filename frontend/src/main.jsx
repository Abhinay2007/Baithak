import React, { Component, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const ForceGraph = lazy(() => import('./ForceGraph.jsx'));
const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8085';
const CSV_EXAMPLE = 'id,name,household,wheelchairAccess,mustSitWith,avoid,avoidZone\nguest-1,Asha Mehta,Mehta family,false,,,\nguest-2,Rohan Mehta,Mehta family,true,,guest-1,';

class OptionalGraphBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div className="graph-empty">The map is unavailable. Your table-by-table seating list is still ready below.</div>;
    }
    return this.props.children;
  }
}

function splitCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
}

function splitIds(value) {
  return value ? value.split(/[;|]/).map((part) => part.trim()).filter(Boolean) : [];
}

function makeGuestId(name, index) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug ? `${slug}-${index + 1}` : `guest-${index + 1}`;
}

function makeTables(tableCount, tableCapacity, accessibleTableCount) {
  return Array.from({ length: tableCount }, (_, index) => ({
    id: `table-${String(index + 1).padStart(2, '0')}`,
    capacity: tableCapacity,
    zoneTag: index < accessibleTableCount
      ? 'wheelchair-accessible'
      : index % 2 === 0 ? 'warm' : 'near-door',
  }));
}

function parseGuestsCsv(text) {
  const rows = splitCsv(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw new Error('Add a header row and at least one guest.');
  const headers = rows[0].map((header) => header.toLowerCase().replace(/[\s_-]/g, ''));
  const column = (name) => headers.indexOf(name.toLowerCase().replace(/[\s_-]/g, ''));
  const nameColumn = column('name');
  if (nameColumn < 0) throw new Error('The CSV needs a name column.');

  const guests = rows.slice(1).map((values, index) => {
    const read = (key) => {
      const position = column(key);
      return position < 0 ? '' : (values[position] || '').trim();
    };
    const name = read('name');
    if (!name) return null;
    const wheelchairValue = read('wheelchairAccess').toLowerCase();
    return {
      id: read('id') || makeGuestId(name, index),
      name,
      household: read('household'),
      wheelchairAccess: ['true', 'yes', '1', 'y'].includes(wheelchairValue),
      mustSitWith: splitIds(read('mustSitWith')),
      avoid: splitIds(read('avoid')),
      avoidZone: read('avoidZone') || null,
    };
  }).filter(Boolean);

  if (guests.length === 0) throw new Error('No guests with names were found in the CSV.');
  const ids = new Set();
  for (const guest of guests) {
    if (ids.has(guest.id)) throw new Error(`Guest id “${guest.id}” appears more than once.`);
    ids.add(guest.id);
  }
  return guests;
}

function App() {
  const [guests, setGuests] = useState([]);
  const [csvText, setCsvText] = useState('');
  const [apiStatus, setApiStatus] = useState('Checking backend…');
  const [csvError, setCsvError] = useState('');
  const [solveError, setSolveError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resolveBusy, setResolveBusy] = useState(false);
  const [resolveError, setResolveError] = useState('');
  const [result, setResult] = useState(null);
  const [lateGuestName, setLateGuestName] = useState('');
  const [lateGuestHousehold, setLateGuestHousehold] = useState('');
  const [lateGuestWheelchair, setLateGuestWheelchair] = useState(false);
  const [lateGuestMustSitWith, setLateGuestMustSitWith] = useState('');
  const [lateGuestAvoid, setLateGuestAvoid] = useState('');
  const [lateGuestAvoidZone, setLateGuestAvoidZone] = useState('');
  const [lastMovedIds, setLastMovedIds] = useState([]);
  const [resolveRevision, setResolveRevision] = useState(0);
  const [movementSummary, setMovementSummary] = useState(null);
  const [tableCount, setTableCount] = useState(40);
  const [tableCapacity, setTableCapacity] = useState(11);
  const [accessibleTableCount, setAccessibleTableCount] = useState(4);
  const tablePlan = useMemo(
    () => makeTables(tableCount, tableCapacity, accessibleTableCount),
    [tableCount, tableCapacity, accessibleTableCount],
  );
  const [pairKind, setPairKind] = useState('avoid');
  const [pairGuestA, setPairGuestA] = useState('');
  const [pairGuestB, setPairGuestB] = useState('');

  useEffect(() => {
    fetch(`${API_BASE}/guests`)
      .then((response) => {
        if (!response.ok) throw new Error(`Backend returned ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (Array.isArray(data)) {
          setGuests(data);
          setApiStatus(`Backend connected · ${data.length} saved guests`);
        } else {
          setApiStatus('Backend connected');
        }
      })
      .catch(() => setApiStatus('Backend unavailable · start Spring Boot to solve'));
  }, []);

  const ruleCount = useMemo(
    () => guests.reduce((total, guest) => total + (guest.avoid?.length || 0) + (guest.mustSitWith?.length || 0), 0) / 2,
    [guests],
  );

  function handleCsvLoad(event) {
    event.preventDefault();
    setCsvError('');
    setSolveError('');
    setResult(null);
    setMovementSummary(null);
    try {
      const parsed = parseGuestsCsv(csvText);
      setGuests(parsed);
      setPairGuestA(parsed[0]?.id || '');
      setPairGuestB(parsed[1]?.id || '');
    } catch (error) {
      setCsvError(error.message);
    }
  }

  function handleFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
    event.target.value = '';
  }

  function toggleWheelchair(guestId) {
    setGuests((current) => current.map((guest) => guest.id === guestId
      ? { ...guest, wheelchairAccess: !guest.wheelchairAccess }
      : guest));
    setResult(null);
    setMovementSummary(null);
  }

  function addPair(event) {
    event.preventDefault();
    if (!pairGuestA || !pairGuestB || pairGuestA === pairGuestB) return;
    const field = pairKind === 'avoid' ? 'avoid' : 'mustSitWith';
    setGuests((current) => current.map((guest) => {
      if (guest.id === pairGuestA && !guest[field].includes(pairGuestB)) {
        return { ...guest, [field]: [...guest[field], pairGuestB] };
      }
      if (guest.id === pairGuestB && !guest[field].includes(pairGuestA)) {
        return { ...guest, [field]: [...guest[field], pairGuestA] };
      }
      return guest;
    }));
    setResult(null);
    setMovementSummary(null);
  }

  async function solve(event) {
    event.preventDefault();
    setSolveError('');
    setResolveError('');
    setResult(null);
    setMovementSummary(null);
    setLastMovedIds([]);
    setResolveRevision(0);
    if (guests.length === 0) {
      setSolveError('Load at least one guest before solving.');
      return;
    }
    if (tableCount < 1 || tableCapacity < 1 || accessibleTableCount > tableCount) {
      setSolveError('Check the table count, capacity, and accessible table count.');
      return;
    }
    const knownIds = new Set(guests.map((guest) => guest.id));
    const dangling = guests.find((guest) => [...guest.avoid, ...guest.mustSitWith]
      .some((relatedId) => !knownIds.has(relatedId)));
    if (dangling) {
      setSolveError(`Remove or update a relationship that points to a guest outside the list (${dangling.name}).`);
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`${API_BASE}/solve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guests,
          tables: tablePlan,
          constraints: {
            mustSitWithWeight: 10,
            zonePreferenceWeight: 3,
            zoneTagPreferences: {},
          },
        }),
      });
      if (!response.ok) {
        const body = await response.text();
        let detail = body;
        try {
          const parsed = JSON.parse(body);
          detail = parsed.detail || parsed.message || body;
        } catch {
          // Keep the plain response body as the error message.
        }
        throw new Error(detail || `Backend returned ${response.status}`);
      }
      const assignment = await response.json();
      if (!Array.isArray(assignment)) throw new Error('The solver returned an unexpected response.');
      setResult({ assignment, tables: tablePlan, guests: [...guests] });
      setApiStatus('Backend connected · solve complete');
    } catch (error) {
      setSolveError(error.message || 'Could not reach the backend.');
    } finally {
      setBusy(false);
    }
  }

  async function resolveLateGuest(event) {
    event.preventDefault();
    setResolveError('');
    if (!result) return;
    const name = lateGuestName.trim();
    if (!name) {
      setResolveError('Enter the guest’s name.');
      return;
    }
    const guest = {
      id: `late-${Date.now().toString(36)}`,
      name,
      household: lateGuestHousehold.trim(),
      wheelchairAccess: lateGuestWheelchair,
      mustSitWith: lateGuestMustSitWith ? [lateGuestMustSitWith] : [],
      avoid: lateGuestAvoid ? [lateGuestAvoid] : [],
      avoidZone: lateGuestAvoidZone || null,
    };
    setResolveBusy(true);
    try {
      const response = await fetch(`${API_BASE}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentAssignment: result.assignment, guest }),
      });
      if (!response.ok) {
        const body = await response.text();
        let detail = body;
        try {
          const parsed = JSON.parse(body);
          detail = parsed.detail || parsed.message || body;
        } catch {
          // Keep a plain response body as the error message.
        }
        throw new Error(detail || `Backend returned ${response.status}`);
      }
      const resolved = await response.json();
      if (!Array.isArray(resolved.assignment) || !Array.isArray(resolved.moved)) {
        throw new Error('The backend returned an unexpected resolve response.');
      }
      const updatedGuests = [...result.guests, guest];
      setGuests(updatedGuests);
      setResult({ ...result, assignment: resolved.assignment, guests: updatedGuests });
      setLastMovedIds(resolved.moved);
      setResolveRevision((revision) => revision + 1);
      setMovementSummary({ moved: resolved.moved.length, total: updatedGuests.length });
      setLateGuestName('');
      setLateGuestHousehold('');
      setLateGuestWheelchair(false);
      setLateGuestMustSitWith('');
      setLateGuestAvoid('');
      setLateGuestAvoidZone('');
      setApiStatus('Backend connected · seating updated');
    } catch (error) {
      setResolveError(error.message || 'Could not resolve the new guest.');
    } finally {
      setResolveBusy(false);
    }
  }

  const groupedResults = useMemo(() => {
    if (!result) return [];
    const guestById = new Map(result.guests.map((guest) => [guest.id, guest]));
    const tableById = new Map(result.tables.map((table) => [table.id, table]));
    const groups = new Map();
    for (const assignment of result.assignment) {
      if (!groups.has(assignment.tableId)) groups.set(assignment.tableId, []);
      groups.get(assignment.tableId).push(guestById.get(assignment.guestId) || {
        id: assignment.guestId,
        name: assignment.guestId,
      });
    }
    return [...groups.entries()]
      .sort(([left], [right]) => (tableById.get(left)?.id || left).localeCompare(tableById.get(right)?.id || right))
      .map(([tableId, assignedGuests]) => ({
        table: tableById.get(tableId) || { id: tableId, capacity: null, zoneTag: '' },
        guests: assignedGuests,
      }));
  }, [result]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Baithak home">
          <span className="brand-mark" aria-hidden="true">B</span>
          <span>Baithak</span>
        </a>
        <div className="topbar-right">
          <span className={`connection-dot ${apiStatus.startsWith('Backend unavailable') ? 'offline' : ''}`} aria-hidden="true" />
          <span className="connection-status" role="status">{apiStatus}</span>
        </div>
      </header>

      <main id="top" className="page-wrap">
        <section className="intro">
          <p className="eyebrow">WEDDING SEATING PLANNER</p>
          <h1>Make room for everyone.</h1>
          <p className="intro-copy">Bring in your guest list, set the important relationships, and build a seating plan that respects them.</p>
        </section>

        <form className="planner-grid" onSubmit={solve}>
          <section className="panel guest-panel" aria-labelledby="guest-title">
            <div className="panel-heading">
              <div>
                <span className="step-label">01 / GUESTS</span>
                <h2 id="guest-title">Guest list</h2>
              </div>
              <span className="count-badge">{guests.length} loaded</span>
            </div>

            <label className="field-label" htmlFor="guest-csv">Paste guest CSV</label>
            <textarea
              id="guest-csv"
              className="csv-input"
              value={csvText}
              onChange={(event) => setCsvText(event.target.value)}
              placeholder={CSV_EXAMPLE}
              spellCheck="false"
            />
            <div className="field-help">Columns: id, name, household, wheelchairAccess, mustSitWith, avoid, avoidZone (optional). Separate relationship IDs with semicolons.</div>
            <div className="csv-actions">
              <button className="button button-secondary" type="button" onClick={() => document.getElementById('csv-file').click()}>
                Choose CSV file
              </button>
              <input id="csv-file" className="visually-hidden" type="file" accept=".csv,text/csv" onChange={handleFile} />
              <button className="button button-secondary" type="button" onClick={handleCsvLoad}>Load guest list</button>
            </div>
            {csvError && <p className="field-error" role="alert">{csvError}</p>}

            <div className="guest-list-heading">
              <h3>Guests in this plan</h3>
              <span>Wheelchair access</span>
            </div>
            <div className="guest-list" aria-live="polite">
              {guests.length === 0 ? (
                <div className="empty-state">Your imported guests will appear here.</div>
              ) : guests.map((guest) => (
                <div className="guest-row" key={guest.id}>
                  <div className="guest-identity">
                    <span className="guest-avatar" aria-hidden="true">{guest.name.trim().charAt(0).toUpperCase() || '?'}</span>
                    <div>
                      <strong>{guest.name}</strong>
                      <span className="guest-meta">
                        {guest.household || guest.id}{guest.avoidZone ? ` · Avoids ${guest.avoidZone}` : ''}
                      </span>
                    </div>
                  </div>
                  <label className="switch-label" htmlFor={`wheelchair-${guest.id}`}>
                    <span className="visually-hidden">Wheelchair access for {guest.name}</span>
                    <input
                      id={`wheelchair-${guest.id}`}
                      type="checkbox"
                      checked={Boolean(guest.wheelchairAccess)}
                      onChange={() => toggleWheelchair(guest.id)}
                    />
                    <span className="switch" aria-hidden="true" />
                  </label>
                </div>
              ))}
            </div>
          </section>

          <div className="right-column">
            <section className="panel rules-panel" aria-labelledby="rules-title">
              <div className="panel-heading">
                <div>
                  <span className="step-label">02 / RELATIONSHIPS</span>
                  <h2 id="rules-title">Seating rules</h2>
                </div>
                <span className="count-badge">{Math.floor(ruleCount)} pairs</span>
              </div>

              <div className="pair-form">
                <label className="field-label" htmlFor="pair-type">Relationship</label>
                <select id="pair-type" value={pairKind} onChange={(event) => setPairKind(event.target.value)}>
                  <option value="avoid">Keep apart</option>
                  <option value="mustSitWith">Must sit together</option>
                </select>
                <div className="pair-selects">
                  <label>
                    <span className="field-label">Guest one</span>
                    <select value={pairGuestA} onChange={(event) => setPairGuestA(event.target.value)} disabled={guests.length === 0}>
                      <option value="">Choose a guest</option>
                      {guests.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="field-label">Guest two</span>
                    <select value={pairGuestB} onChange={(event) => setPairGuestB(event.target.value)} disabled={guests.length < 2}>
                      <option value="">Choose a guest</option>
                      {guests.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}
                    </select>
                  </label>
                </div>
                <button className="button button-add" type="button" onClick={addPair} disabled={!pairGuestA || !pairGuestB || pairGuestA === pairGuestB}>
                  Add pair rule
                </button>
              </div>

              <div className="rule-legend">
                <span><i className="legend-dot avoid" />Keep apart</span>
                <span><i className="legend-dot together" />Must sit together</span>
              </div>
            </section>

            <section className="panel table-plan" aria-labelledby="table-plan-title">
              <div className="panel-heading compact-heading">
                <div>
                  <span className="step-label">03 / ROOM</span>
                  <h2 id="table-plan-title">Table plan</h2>
                </div>
              </div>
              <div className="table-plan-fields">
                <label>
                  <span className="field-label">Number of tables</span>
                  <input type="number" min="1" max="100" value={tableCount} onChange={(event) => setTableCount(Number(event.target.value))} />
                </label>
                <label>
                  <span className="field-label">Seats per table</span>
                  <input type="number" min="1" max="40" value={tableCapacity} onChange={(event) => setTableCapacity(Number(event.target.value))} />
                </label>
                <label>
                  <span className="field-label">Accessible tables</span>
                  <input type="number" min="0" max={tableCount} value={accessibleTableCount} onChange={(event) => setAccessibleTableCount(Number(event.target.value))} />
                </label>
              </div>
              <p className="table-plan-note">Accessible tables are grouped first. Other tables alternate between warm and near-door zones.</p>
            </section>

            <div className="solve-actions">
              {solveError && <p className="solve-error" role="alert">{solveError}</p>}
              <button className="button button-primary" type="submit" disabled={busy || guests.length === 0}>
                {busy ? 'Finding seats…' : 'Build seating plan'}
                {!busy && <span aria-hidden="true">→</span>}
              </button>
              <p className="solve-note">Hard constraints stay fixed. The solver balances the rest.</p>
            </div>
          </div>
        </form>

        {guests.length > 0 && (
          <section className="panel graph-panel" aria-labelledby="graph-title">
            <div className="panel-heading graph-heading">
              <div>
                <span className="step-label">LIVE RELATIONSHIP MAP</span>
                <h2 id="graph-title">Every guest, connected</h2>
              </div>
              <span className="count-badge graph-count">{guests.length} guests · {result?.assignment?.length ? new Set(result.assignment.map((item) => item.tableId)).size + ' tables' : 'not seated yet'}</span>
            </div>
            <p className="graph-description">Each dot is a guest. Table cards show assigned seats; hover over a dot for the guest’s name.</p>
            <div className="graph-legend" aria-label="Relationship legend">
              <span><i className="graph-line avoid" />Keep apart</span>
              <span><i className="graph-line together" />Must sit together</span>
              <span><i className="graph-node-key" />One guest</span>
            </div>
            <OptionalGraphBoundary>
              <Suspense fallback={<div className="graph-empty">Preparing the relationship map…</div>}>
                <ForceGraph
                  guests={result?.guests || guests}
                  tables={result?.tables || tablePlan}
                  assignment={result?.assignment || null}
                  resolveRevision={resolveRevision}
                  movedIds={lastMovedIds}
                />
              </Suspense>
            </OptionalGraphBoundary>
            <p className="graph-note">
              {resolveRevision > 0
                ? 'Only guests listed in the latest moved response are animating to their new tables.'
                : result ? 'Guest groups are moving toward their assigned tables.' : 'Add relationship rules above to connect guests in the map.'}
            </p>
          </section>
        )}

        {result && (
          <>
            <section className="panel late-guest-panel" aria-labelledby="late-guest-title">
              <div className="panel-heading">
                <div>
                  <span className="step-label">LATE ARRIVAL</span>
                  <h2 id="late-guest-title">Add a guest</h2>
                </div>
                <span className="count-badge">Keeps the current plan steady</span>
              </div>
              <form className="late-guest-form" onSubmit={resolveLateGuest}>
                <label htmlFor="late-guest-name">
                  <span className="field-label">Guest name</span>
                  <input id="late-guest-name" value={lateGuestName} onChange={(event) => setLateGuestName(event.target.value)} required />
                </label>
                <label htmlFor="late-guest-household">
                  <span className="field-label">Household</span>
                  <input id="late-guest-household" value={lateGuestHousehold} onChange={(event) => setLateGuestHousehold(event.target.value)} />
                </label>
                <label htmlFor="late-guest-must-sit-with">
                  <span className="field-label">Must sit with</span>
                  <select id="late-guest-must-sit-with" value={lateGuestMustSitWith} onChange={(event) => setLateGuestMustSitWith(event.target.value)}>
                    <option value="">No preference</option>
                    {result.guests.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}
                  </select>
                </label>
                <label htmlFor="late-guest-avoid">
                  <span className="field-label">Keep apart from</span>
                  <select id="late-guest-avoid" value={lateGuestAvoid} onChange={(event) => setLateGuestAvoid(event.target.value)}>
                    <option value="">No restriction</option>
                    {result.guests.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}
                  </select>
                </label>
                <label htmlFor="late-guest-avoid-zone">
                  <span className="field-label">Zone preference</span>
                  <select id="late-guest-avoid-zone" value={lateGuestAvoidZone} onChange={(event) => setLateGuestAvoidZone(event.target.value)}>
                    <option value="">No preference</option>
                    <option value="warm">Avoid warm</option>
                    <option value="near-door">Avoid near-door</option>
                    <option value="wheelchair-accessible">Avoid wheelchair-accessible</option>
                  </select>
                </label>
                <label className="late-wheelchair">
                  <input type="checkbox" checked={lateGuestWheelchair} onChange={(event) => setLateGuestWheelchair(event.target.checked)} />
                  <span>Needs wheelchair access</span>
                </label>
                {resolveError && <p className="field-error late-error" role="alert">{resolveError}</p>}
                <button className="button button-primary late-submit" type="submit" disabled={resolveBusy}>
                  {resolveBusy ? 'Updating seats…' : 'Resolve seating'}
                  {!resolveBusy && <span aria-hidden="true">→</span>}
                </button>
              </form>
            </section>

            <section className="results-section" aria-labelledby="results-title" aria-live="polite">
              <div className="results-heading">
                <div>
                  <span className="step-label">SOLVER RESULT</span>
                  <h2 id="results-title">Seating by table</h2>
                </div>
                <span className="count-badge">{result.assignment.length} guests seated</span>
              </div>
              {movementSummary && (
                <div
                  className={`movement-summary ${movementSummary.moved === 0 ? 'movement-summary-zero' : 'movement-summary-changed'}`}
                  role="status"
                >
                  {movementSummary.moved === 0 && <strong>No one needed to move.</strong>}
                  <span>{movementSummary.moved} of {movementSummary.total} guests moved.</span>
                </div>
              )}
              {groupedResults.length === 0 ? (
                <div className="empty-state results-empty">No assignments were returned.</div>
              ) : (
                <div className="table-results">
                  {groupedResults.map(({ table, guests: assignedGuests }) => (
                    <article className="table-result" key={table.id}>
                      <div className="table-result-heading">
                        <div>
                          <span className="table-kicker">TABLE</span>
                          <h3>{table.id.replace('table-', 'Table ')}</h3>
                        </div>
                        <span className="seat-count">{assignedGuests.length}{table.capacity ? ` / ${table.capacity}` : ''} seats</span>
                      </div>
                      {table.zoneTag && <span className="zone-tag">{table.zoneTag}</span>}
                      <ul>
                        {assignedGuests.map((guest) => {
                          const moved = lastMovedIds.includes(guest.id);
                          return (
                            <li className={moved ? 'guest-result-entry guest-result-entry-moved' : 'guest-result-entry'} key={guest.id}>
                              <span>{guest.name}</span>
                              {moved && <span className="moved-badge">Moved</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
      <footer className="page-footer"><span>Baithak</span><span>Made for a thoughtful celebration.</span></footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
