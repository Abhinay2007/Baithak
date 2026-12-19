import React, { Component, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/manrope';
import './style.css';
import LandingPage from './LandingPage.jsx';
import SeatingReport from './SeatingReport.jsx';
import SaveShare from './SaveShare.jsx';
import SharedPlanner from './SharedPlanner.jsx';

const ForceGraph = lazy(() => import('./ForceGraph.jsx'));
const ThreeBackground = lazy(() => import('./ThreeBackground.jsx'));
const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8085';
const SOLVE_CONSTRAINTS = { mustSitWithWeight: 10, zonePreferenceWeight: 3, zoneTagPreferences: {} };
const CSV_EXAMPLE = 'id,name,household,wheelchairAccess,mustSitWith,avoid,avoidZone\nguest-1,Asha Mehta,Mehta family,false,,,\nguest-2,Rohan Mehta,Mehta family,true,,guest-1,';

const ICON_PATHS = {
  arrow: (
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M5 20h14" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
      <path d="M9 4v16" />
    </>
  ),
  edit: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ),
  spark: (
    <>
      <path d="m12 3 1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3Z" />
      <path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  access: (
    <>
      <circle cx="13" cy="5.5" r="2" />
      <path d="M13 9.5v5h4l1.5 4" />
      <path d="M13 14.5H8.5" />
      <circle cx="8.5" cy="16" r="4.5" />
      <path d="M17.5 18.5H20" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </>
  ),
  pin: (
    <>
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3.5 6h.01" />
      <path d="M3.5 12h.01" />
      <path d="M3.5 18h.01" />
    </>
  ),
  seat: (
    <>
      <path d="M6 19v-2" />
      <path d="M18 19v-2" />
      <path d="M6 11V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4" />
      <path d="M4 11a2 2 0 0 1 2 2v2h12v-2a2 2 0 0 1 2-2" />
      <path d="M6 15h12v2a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-2Z" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5" />
      <path d="M12 16h.01" />
    </>
  ),
};

function Icon({ name, size = 18, strokeWidth = 1.8, className = '' }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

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

const CSV_COLUMN_LABELS = {
  id: 'ID',
  name: 'Guest',
  household: 'Household',
  wheelchairaccess: 'Wheelchair',
  mustsitwith: 'Must sit with',
  avoid: 'Avoid',
  avoidzone: 'Avoid zone',
};

function csvHeaderKey(header) {
  return String(header || '').toLowerCase().replace(/[\s_-]/g, '');
}

function csvColumnLabel(header, index) {
  return CSV_COLUMN_LABELS[csvHeaderKey(header)] || String(header || '').trim() || `Column ${index + 1}`;
}

function CsvCell({ header, value }) {
  const key = csvHeaderKey(header);
  const trimmed = String(value || '').trim();
  if (!trimmed) return <span className="csv-empty">—</span>;
  if (key === 'wheelchairaccess') {
    const needsAccess = ['true', 'yes', '1', 'y'].includes(trimmed.toLowerCase());
    return <span className={`csv-flag${needsAccess ? ' yes' : ''}`}>{needsAccess ? 'Yes' : 'No'}</span>;
  }
  if (key === 'mustsitwith' || key === 'avoid') {
    const ids = trimmed.split(/[;|]/).map((part) => part.trim()).filter(Boolean);
    return (
      <span className="csv-id-list">
        {ids.map((id, index) => <span className="csv-id-chip" key={`${id}-${index}`}>{id}</span>)}
      </span>
    );
  }
  if (key === 'avoidzone') return <span className="csv-zone">{trimmed}</span>;
  return trimmed;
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

function PlannerApp({ onHome, initialPlan = null }) {
  const [guests, setGuests] = useState(initialPlan?.guests || []);
  const [csvText, setCsvText] = useState('');
  const [csvView, setCsvView] = useState('text');
  const [csvFileName, setCsvFileName] = useState('');
  const [apiStatus, setApiStatus] = useState('Checking backend…');
  const [csvError, setCsvError] = useState('');
  const [solveError, setSolveError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resolveBusy, setResolveBusy] = useState(false);
  const [resolveError, setResolveError] = useState('');
  const [result, setResult] = useState(initialPlan);
  const [report, setReport] = useState(initialPlan?.report || '');
  const [planConstraints] = useState(initialPlan?.constraints || SOLVE_CONSTRAINTS);
  const [loadedTables, setLoadedTables] = useState(initialPlan?.tables || null);
  const [lateGuestName, setLateGuestName] = useState('');
  const [lateGuestHousehold, setLateGuestHousehold] = useState('');
  const [lateGuestWheelchair, setLateGuestWheelchair] = useState(false);
  const [lateGuestMustSitWith, setLateGuestMustSitWith] = useState('');
  const [lateGuestAvoid, setLateGuestAvoid] = useState('');
  const [lateGuestAvoidZone, setLateGuestAvoidZone] = useState('');
  const [lastMovedIds, setLastMovedIds] = useState(initialPlan?.moved || []);
  const [resolveRevision, setResolveRevision] = useState(0);
  const [movementSummary, setMovementSummary] = useState(null);
  const [tableCount, setTableCount] = useState(initialPlan?.tables.length || 40);
  const [tableCapacity, setTableCapacity] = useState(initialPlan?.tables[0]?.capacity || 11);
  const [accessibleTableCount, setAccessibleTableCount] = useState(initialPlan
    ? initialPlan.tables.filter((table) => table.zoneTag === 'wheelchair-accessible').length : 4);
  const tablePlan = useMemo(
    () => loadedTables || makeTables(tableCount, tableCapacity, accessibleTableCount),
    [loadedTables, tableCount, tableCapacity, accessibleTableCount],
  );
  const csvPreview = useMemo(() => {
    if (!csvText.trim()) return null;
    const rows = splitCsv(csvText);
    if (rows.length === 0) return null;
    return { headers: rows[0], rows: rows.slice(1) };
  }, [csvText]);
  const [pairKind, setPairKind] = useState('avoid');
  const [pairGuestA, setPairGuestA] = useState('');
  const [pairGuestB, setPairGuestB] = useState('');

  useEffect(() => {
    if (initialPlan) {
      setApiStatus('Shared plan loaded');
      return;
    }
    fetch(`${API_BASE}/guests`)
      .then((response) => {
        if (!response.ok) throw new Error(`Backend returned ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (Array.isArray(data)) {
          setGuests(data);
          setApiStatus(data.length > 0 ? `Backend connected · ${data.length} saved guests` : 'Backend connected');
        } else {
          setApiStatus('Backend connected');
        }
      })
      .catch(() => setApiStatus('Backend unavailable · start Spring Boot to solve'));
  }, [initialPlan]);

  const seatingRules = useMemo(() => {
    const guestNames = new Map(guests.map((guest) => [guest.id, guest.name]));
    const rules = new Map();
    const addRelation = (guestId, relatedId, kind) => {
      if (!guestId || !relatedId || guestId === relatedId) return;
      const firstId = guestId < relatedId ? guestId : relatedId;
      const secondId = guestId < relatedId ? relatedId : guestId;
      const key = `${firstId}\u0000${secondId}`;
      let rule = rules.get(key);
      if (!rule) {
        rule = {
          key,
          firstId,
          secondId,
          firstName: guestNames.get(firstId) || `Unknown guest (${firstId})`,
          secondName: guestNames.get(secondId) || `Unknown guest (${secondId})`,
          kinds: new Set(),
        };
        rules.set(key, rule);
      }
      rule.kinds.add(kind);
    };
    guests.forEach((guest) => {
      (guest.avoid || []).forEach((relatedId) => addRelation(guest.id, relatedId, 'avoid'));
      (guest.mustSitWith || []).forEach((relatedId) => addRelation(guest.id, relatedId, 'mustSitWith'));
    });
    return [...rules.values()]
      .map((rule) => {
        const kinds = ['avoid', 'mustSitWith'].filter((kind) => rule.kinds.has(kind));
        return { ...rule, kinds, conflict: kinds.length > 1 };
      })
      .sort((left, right) => left.firstName.localeCompare(right.firstName)
        || left.secondName.localeCompare(right.secondName));
  }, [guests]);
  const conflictingRuleCount = seatingRules.filter((rule) => rule.conflict).length;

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
      if (csvText.trim()) setCsvView('table');
    } catch (error) {
      setCsvError(error.message);
      setCsvView('text');
    }
  }

  function handleFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setCsvFileName(file.name);
      setCsvView('table');
      setCsvError('');
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  async function loadDemoCsv() {
    setCsvError('');
    setSolveError('');
    clearSolvedPlan();
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}guests_400.csv`);
      if (!response.ok) throw new Error('Could not load the built-in 400-guest demo.');
      const text = await response.text();
      const parsed = parseGuestsCsv(text);
      setCsvText(text);
      setCsvFileName('400-guest wedding demo.csv');
      setCsvView('table');
      setGuests(parsed);
      setPairGuestA(parsed[0]?.id || '');
      setPairGuestB(parsed[1]?.id || '');
      setLoadedTables(null);
      setTableCount(40);
      setTableCapacity(11);
      setAccessibleTableCount(6);
    } catch (error) {
      setCsvError(error.message || 'Could not load the built-in demo.');
    }
  }

  function handleCsvTextChange(event) {
    setCsvText(event.target.value);
    setCsvFileName('');
  }

  function toggleWheelchair(guestId) {
    setGuests((current) => current.map((guest) => guest.id === guestId
      ? { ...guest, wheelchairAccess: !guest.wheelchairAccess }
      : guest));
    setResult(null);
    setMovementSummary(null);
  }

  function clearSolvedPlan() {
    setResult(null);
    setReport('');
    setMovementSummary(null);
    setLastMovedIds([]);
    setResolveRevision(0);
    setSolveError('');
    setResolveError('');
  }

  function updatePairRule(firstId, secondId, field) {
    setGuests((current) => current.map((guest) => {
      let relatedId = null;
      if (guest.id === firstId) relatedId = secondId;
      else if (guest.id === secondId) relatedId = firstId;
      if (!relatedId) return guest;
      const nextAvoid = (guest.avoid || []).filter((id) => id !== relatedId);
      const nextMustSitWith = (guest.mustSitWith || []).filter((id) => id !== relatedId);
      if (field === 'avoid') nextAvoid.push(relatedId);
      else nextMustSitWith.push(relatedId);
      return { ...guest, avoid: nextAvoid, mustSitWith: nextMustSitWith };
    }));
    clearSolvedPlan();
  }

  function removePair(firstId, secondId) {
    setGuests((current) => current.map((guest) => {
      let relatedId = null;
      if (guest.id === firstId) relatedId = secondId;
      else if (guest.id === secondId) relatedId = firstId;
      if (!relatedId) return guest;
      const currentAvoid = guest.avoid || [];
      const currentMustSitWith = guest.mustSitWith || [];
      const nextAvoid = currentAvoid.filter((id) => id !== relatedId);
      const nextMustSitWith = currentMustSitWith.filter((id) => id !== relatedId);
      if (nextAvoid.length === currentAvoid.length && nextMustSitWith.length === currentMustSitWith.length) {
        return guest;
      }
      return { ...guest, avoid: nextAvoid, mustSitWith: nextMustSitWith };
    }));
    clearSolvedPlan();
  }

  function addPair(event) {
    event.preventDefault();
    if (!pairGuestA || !pairGuestB || pairGuestA === pairGuestB) return;
    const field = pairKind === 'avoid' ? 'avoid' : 'mustSitWith';
    updatePairRule(pairGuestA, pairGuestB, field);
  }

  async function solve(event) {
    event.preventDefault();
    setSolveError('');
    setResolveError('');
    setResult(null);
    setReport('');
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
          constraints: planConstraints,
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
      setResult({ assignment, tables: tablePlan, guests: [...guests], constraints: planConstraints,
        moved: null, previousAssignment: null });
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
        body: JSON.stringify({ currentAssignment: result.assignment, guest,
          plan: { guests: result.guests, tables: result.tables, constraints: result.constraints } }),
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
      setReport('');
      setGuests(updatedGuests);
      setResult({ ...result, assignment: resolved.assignment, guests: updatedGuests,
        moved: resolved.moved, previousAssignment: result.assignment });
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

  const backendOffline = apiStatus.startsWith('Backend unavailable');

  return (
    <div className="app-shell">
      <Suspense fallback={null}>
        <ThreeBackground />
      </Suspense>

      <header className="topbar">
        <div className="topbar-inner">
          <a
            className="brand"
            href="#top"
            aria-label="Baithak home"
            onClick={(event) => {
              if (onHome) {
                event.preventDefault();
                onHome();
              }
            }}
          >
            <span className="brand-mark" aria-hidden="true">B</span>
            <span className="brand-copy">
              <span className="brand-name">Baithak</span>
              <span className="brand-tag">Seating atelier</span>
            </span>
          </a>
          <div className="topbar-right">
            <span className="topbar-kicker">Guest list to seating plan</span>
            <span className={`status-pill${backendOffline ? ' offline' : ''}`}>
              <span className="connection-dot" aria-hidden="true" />
              <span className="connection-status" role="status">{apiStatus}</span>
            </span>
          </div>
        </div>
      </header>

      <main id="top" className="page-wrap">
        <section className="intro" aria-labelledby="page-title">
          <div className="intro-copy-wrap">
            <p className="eyebrow"><span className="eyebrow-rule" aria-hidden="true" />Wedding seating planner</p>
            <h1 id="page-title">Make room for <em>everyone.</em></h1>
            <p className="intro-copy">Bring in your guest list, set the important relationships, and build a seating plan that respects them.</p>
          </div>
          <ul className="hero-points" aria-label="What Baithak handles">
            <li>
              <span className="hero-point-icon"><Icon name="access" size={17} /></span>
              <span><strong>Wheelchair-aware</strong> table placement</span>
            </li>
            <li>
              <span className="hero-point-icon"><Icon name="users" size={17} /></span>
              <span><strong>Together &amp; apart</strong> guest rules</span>
            </li>
            <li>
              <span className="hero-point-icon"><Icon name="spark" size={17} /></span>
              <span><strong>Soft preferences</strong> balanced by the solver</span>
            </li>
          </ul>
        </section>

        <form id="planner" className="planner-grid" onSubmit={solve}>
          <section className="panel guest-panel" aria-labelledby="guest-title">
            <div className="panel-heading">
              <div className="panel-title">
                <span className="step-index" aria-hidden="true">01</span>
                <div>
                  <span className="step-label">Guests</span>
                  <h2 id="guest-title">Guest list</h2>
                </div>
              </div>
              <span className="count-badge">{guests.length} loaded</span>
            </div>

            <label className="field-label" htmlFor={csvPreview && csvView === 'table' ? undefined : 'guest-csv'}>Paste guest CSV</label>
            {csvPreview && csvView === 'table' ? (
              <div className="csv-preview">
                <div className="csv-preview-bar">
                  <div className="csv-preview-meta">
                    <span className="csv-file-chip" title={csvFileName || 'CSV table preview'}>
                      <Icon name="table" size={13} />
                      {csvFileName || 'Pasted CSV'}
                    </span>
                    <span>{csvPreview.rows.length} {csvPreview.rows.length === 1 ? 'row' : 'rows'} · {csvPreview.headers.length} columns</span>
                    <span className="csv-swipe-hint">Swipe table →</span>
                  </div>
                  <button type="button" className="csv-view-button" onClick={() => setCsvView('text')}>
                    <Icon name="edit" size={13} />
                    Edit CSV
                  </button>
                </div>
                <div className="csv-table-scroll" role="region" aria-label="CSV table preview" tabIndex={0}>
                  <table className="csv-table">
                    <thead>
                      <tr>
                        <th className="csv-row-number" scope="col">#</th>
                        {csvPreview.headers.map((header, index) => (
                          <th key={`${header}-${index}`} scope="col">{csvColumnLabel(header, index)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {csvPreview.rows.length === 0 ? (
                        <tr>
                          <td className="csv-table-empty" colSpan={csvPreview.headers.length + 1}>No data rows yet. Add guest rows below the header.</td>
                        </tr>
                      ) : csvPreview.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          <td className="csv-row-number">{rowIndex + 1}</td>
                          {csvPreview.headers.map((header, colIndex) => (
                            <td key={`${rowIndex}-${colIndex}`} title={row[colIndex] || ''}>
                              <CsvCell header={header} value={row[colIndex] || ''} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <>
                <textarea
                  id="guest-csv"
                  className="csv-input"
                  value={csvText}
                  onChange={handleCsvTextChange}
                  placeholder={CSV_EXAMPLE}
                  spellCheck="false"
                />
                {csvPreview && (
                  <div className="csv-text-footer">
                    <span>{csvPreview.rows.length} {csvPreview.rows.length === 1 ? 'row' : 'rows'} ready to preview</span>
                    <button type="button" className="csv-view-button" onClick={() => setCsvView('table')}>
                      <Icon name="table" size={13} />
                      Table preview
                    </button>
                  </div>
                )}
              </>
            )}
            <div className="field-help">Columns: id, name, household, wheelchairAccess, mustSitWith, avoid, avoidZone (optional). Separate relationship IDs with semicolons.</div>
            <div className="csv-actions">
              <button className="button button-tonal" type="button" onClick={loadDemoCsv}>
                <Icon name="users" size={16} />
                Load 400-guest demo
              </button>
              <button className="button button-secondary" type="button" onClick={() => document.getElementById('csv-file').click()}>
                <Icon name="upload" size={16} />
                Choose CSV file
              </button>
              <input id="csv-file" className="visually-hidden" type="file" accept=".csv,text/csv" onChange={handleFile} tabIndex={-1} />
              <button className="button button-tonal" type="button" onClick={handleCsvLoad}>
                <Icon name="list" size={16} />
                Load guest list
              </button>
            </div>
            {csvError && (
              <p className="field-error" role="alert">
                <Icon name="alert" size={15} />
                <span>{csvError}</span>
              </p>
            )}

            <div className="guest-list-heading">
              <h3>Guests in this plan</h3>
              <span>Wheelchair access</span>
            </div>
            <div className="guest-list" aria-live="polite">
              {guests.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-icon" aria-hidden="true"><Icon name="users" size={20} /></span>
                  <span>Your imported guests will appear here.</span>
                </div>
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
                <div className="panel-title">
                  <span className="step-index" aria-hidden="true">02</span>
                  <div>
                    <span className="step-label">Relationships</span>
                    <h2 id="rules-title">Seating rules</h2>
                  </div>
                </div>
                <span className="count-badge">{seatingRules.length} {seatingRules.length === 1 ? 'pair' : 'pairs'}</span>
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
                  <Icon name="plus" size={16} />
                  Add pair rule
                </button>
              </div>

              <div className="rule-list-header">
                <span>Applied rules</span>
                {conflictingRuleCount > 0 && (
                  <span className="rule-conflict-count">
                    <Icon name="alert" size={12} />
                    {conflictingRuleCount} conflict{conflictingRuleCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              {seatingRules.length === 0 ? (
                <p className="rule-empty">No pair rules yet. Choose two guests above to add one.</p>
              ) : (
                <ul className="rule-list" aria-label="Applied pair rules">
                  {seatingRules.map((rule) => {
                    const hasAvoid = rule.kinds.includes('avoid');
                    const hasTogether = rule.kinds.includes('mustSitWith');
                    const pairLabel = `${rule.firstName} and ${rule.secondName}`;
                    return (
                      <li className={rule.conflict ? 'rule-item conflict' : 'rule-item'} key={rule.key}>
                        <div className="rule-copy">
                          <strong>{rule.firstName}<span aria-hidden="true"> · </span>{rule.secondName}</strong>
                          {rule.conflict && (
                            <span className="rule-warning">
                              <Icon name="alert" size={12} />
                              Conflicting rules — choose one
                            </span>
                          )}
                        </div>
                        <div className="rule-controls">
                          <div className="rule-toggle" role="group" aria-label={`Seating rule for ${pairLabel}`}>
                            <button
                              type="button"
                              className={hasAvoid ? 'rule-type avoid active' : 'rule-type avoid'}
                              aria-pressed={hasAvoid}
                              onClick={() => updatePairRule(rule.firstId, rule.secondId, 'avoid')}
                            >
                              <i className="legend-dot avoid" aria-hidden="true" />
                              Apart
                            </button>
                            <button
                              type="button"
                              className={hasTogether ? 'rule-type mustSitWith active' : 'rule-type mustSitWith'}
                              aria-pressed={hasTogether}
                              onClick={() => updatePairRule(rule.firstId, rule.secondId, 'mustSitWith')}
                            >
                              <i className="legend-dot together" aria-hidden="true" />
                              Together
                            </button>
                          </div>
                          <button
                            type="button"
                            className="rule-remove"
                            aria-label={`Remove rule between ${pairLabel}`}
                            title="Remove rule"
                            onClick={() => removePair(rule.firstId, rule.secondId)}
                          >
                            <Icon name="close" size={14} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="rule-legend">
                <span><i className="legend-dot avoid" />Keep apart</span>
                <span><i className="legend-dot together" />Must sit together</span>
              </div>
            </section>

            <section className="panel table-plan" aria-labelledby="table-plan-title">
              <div className="panel-heading compact-heading">
                <div className="panel-title">
                  <span className="step-index" aria-hidden="true">03</span>
                  <div>
                    <span className="step-label">Room</span>
                    <h2 id="table-plan-title">Table plan</h2>
                  </div>
                </div>
                <span className="panel-deco" aria-hidden="true"><Icon name="seat" size={19} /></span>
              </div>
              <div className="table-plan-fields">
                <label>
                  <span className="field-label">Number of tables</span>
                  <input type="number" min="1" max="100" value={tableCount} onChange={(event) => { setLoadedTables(null); setTableCount(Number(event.target.value)); }} />
                </label>
                <label>
                  <span className="field-label">Seats per table</span>
                  <input type="number" min="1" max="40" value={tableCapacity} onChange={(event) => { setLoadedTables(null); setTableCapacity(Number(event.target.value)); }} />
                </label>
                <label>
                  <span className="field-label">Accessible tables</span>
                  <input type="number" min="0" max={tableCount} value={accessibleTableCount} onChange={(event) => { setLoadedTables(null); setAccessibleTableCount(Number(event.target.value)); }} />
                </label>
              </div>
              <p className="table-plan-note">Accessible tables are grouped first. Other tables alternate between warm and near-door zones.</p>
            </section>

            <div className="solve-actions">
              {solveError && (
                <p className="solve-error" role="alert">
                  <Icon name="alert" size={16} />
                  <span>{solveError}</span>
                </p>
              )}
              <button className="button button-primary" type="submit" disabled={busy || guests.length === 0}>
                <span>{busy ? 'Finding seats…' : 'Build seating plan'}</span>
                {!busy && <span className="button-arrow" aria-hidden="true"><Icon name="arrow" size={18} /></span>}
              </button>
              <p className="solve-note">Hard constraints stay fixed. The solver balances the rest.</p>
            </div>
          </div>
        </form>

        {guests.length > 0 && (
          <section className="panel graph-panel" aria-labelledby="graph-title">
            <div className="panel-heading graph-heading">
              <div className="panel-title">
                <span className="step-index step-index-light" aria-hidden="true"><Icon name="link" size={17} /></span>
                <div>
                  <span className="step-label">Live relationship map</span>
                  <h2 id="graph-title">Every guest, connected</h2>
                </div>
              </div>
              <span className="count-badge graph-count">{guests.length} guests · {result?.assignment?.length ? new Set(result.assignment.map((item) => item.tableId)).size + ' tables' : 'not seated yet'}</span>
            </div>
            <div className="graph-topline">
              <p className="graph-description">Dot colour matches each guest’s table. Hover, focus or tap a guest to trace their rules; cards show seats filled and zone.</p>
              <div className="graph-legend" aria-label="Relationship legend">
                <span><i className="graph-line avoid" />Keep apart</span>
                <span><i className="graph-line together" />Must sit together</span>
                <span><i className="graph-node-key" />Coloured by table</span>
              </div>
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
                ? 'Only guests listed in the latest moved response changed tables; everyone else stayed put.'
                : result ? 'Each dot sits inside its assigned table card. Hover, focus or tap a guest to trace their relationships.' : 'Add relationship rules above to connect guests in the map.'}
            </p>
          </section>
        )}

        {result && (
          <>
            <section className="panel late-guest-panel" aria-labelledby="late-guest-title">
              <div className="panel-heading">
                <div className="panel-title">
                  <span className="step-index" aria-hidden="true"><Icon name="plus" size={18} /></span>
                  <div>
                    <span className="step-label">Late arrival</span>
                    <h2 id="late-guest-title">Add a guest</h2>
                  </div>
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
                {resolveError && (
                  <p className="field-error late-error" role="alert">
                    <Icon name="alert" size={15} />
                    <span>{resolveError}</span>
                  </p>
                )}
                <button className="button button-primary late-submit" type="submit" disabled={resolveBusy}>
                  <span>{resolveBusy ? 'Updating seats…' : 'Resolve seating'}</span>
                  {!resolveBusy && <span className="button-arrow" aria-hidden="true"><Icon name="arrow" size={18} /></span>}
                </button>
              </form>
            </section>

            <section className="results-section" aria-labelledby="results-title" aria-live="polite">
              <div className="results-heading">
                <div className="panel-title">
                  <span className="step-index" aria-hidden="true"><Icon name="seat" size={18} /></span>
                  <div>
                    <span className="step-label">Solver result</span>
                    <h2 id="results-title">Seating by table</h2>
                  </div>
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
                          <span className="table-kicker">Table</span>
                          <h3>{table.id.replace('table-', 'Table ')}</h3>
                        </div>
                        <span className="seat-count">{assignedGuests.length}{table.capacity ? ` / ${table.capacity}` : ''} seats</span>
                      </div>
                      {table.zoneTag && <span className="zone-tag"><Icon name="pin" size={12} />{table.zoneTag}</span>}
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
            <SeatingReport key={resolveRevision} apiBase={API_BASE} plan={result} report={report} onReportChange={setReport} />
            <SaveShare key={resolveRevision} apiBase={API_BASE} plan={result} report={report} />
          </>
        )}
      </main>
      <footer className="page-footer">
        <div className="footer-inner">
          <span className="footer-brand"><span className="footer-mark" aria-hidden="true">B</span>Baithak</span>
          <span>Made for a thoughtful celebration.</span>
        </div>
      </footer>
    </div>
  );
}

const EASE_IN_OUT = [0.65, 0, 0.35, 1];

function currentPlanId() {
  return window.location.pathname.match(/^\/plan\/([^/]+)\/?$/)?.[1] || null;
}

function App() {
  const reduceMotion = useReducedMotion();
  const [planId, setPlanId] = useState(currentPlanId);
  const [view, setView] = useState(() => (currentPlanId() ? 'app' : 'landing'));
  // 'hidden' → 'in' (curtain sweeps in) → 'out' (curtain lifts over the planner)
  const [curtain, setCurtain] = useState('hidden');
  const timers = useRef([]);
  const transitionRef = useRef(false);

  useEffect(() => {
    const syncView = () => {
      const id = currentPlanId();
      setPlanId(id);
      setView(id ? 'app' : 'landing');
    };
    window.addEventListener('popstate', syncView);
    window.addEventListener('hashchange', syncView);
    return () => {
      window.removeEventListener('popstate', syncView);
      window.removeEventListener('hashchange', syncView);
    };
  }, []);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    return () => timers.current.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    document.title = view === 'landing'
      ? 'Baithak — Seating for 400, without the family drama'
      : 'Baithak — Wedding seating planner';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', view === 'landing' ? '#111b18' : '#f5eee3');
    }
  }, [view]);

  const goToPlanner = () => {
    if (curtain !== 'hidden' || transitionRef.current) return;
    if (reduceMotion) {
      window.history.pushState({}, '', '/#planner');
      setPlanId(null);
      setView('app');
      window.scrollTo(0, 0);
      return;
    }
    transitionRef.current = true;
    setCurtain('in');
    timers.current.push(setTimeout(() => {
      window.history.pushState({}, '', '/#planner');
      setPlanId(null);
      setView('app');
      window.scrollTo(0, 0);
      setCurtain('out');
    }, 470));
    timers.current.push(setTimeout(() => {
      setCurtain('hidden');
      transitionRef.current = false;
    }, 1040));
  };

  const goToLanding = () => {
    timers.current.forEach(clearTimeout);
    transitionRef.current = false;
    setCurtain('hidden');
    if (window.location.hash || window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setPlanId(null);
    setView('landing');
    window.scrollTo(0, 0);
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" initial={false}>
        {view === 'landing' ? (
          <motion.div
            key="landing"
            initial={false}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0.01 : 0.32, ease: EASE_IN_OUT } }}
          >
            <LandingPage onTry={goToPlanner} />
          </motion.div>
        ) : (
          <motion.div
            key="planner"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0.01 : 0.5, ease: [0.22, 1, 0.36, 1], delay: reduceMotion ? 0 : 0.05 }}
          >
            {planId ? (
              <SharedPlanner key={planId} apiBase={API_BASE} planId={planId}>
                {(plan) => <PlannerApp key={planId} onHome={goToLanding} initialPlan={plan} />}
              </SharedPlanner>
            ) : <PlannerApp onHome={goToLanding} />}
          </motion.div>
        )}
      </AnimatePresence>

      {curtain !== 'hidden' && (
        <div className={`lp-curtain${curtain === 'out' ? ' is-leaving' : ''}`} aria-hidden="true">
          {[0, 1, 2, 3].map((panel) => (
            <motion.span
              key={panel}
              className={`lp-curtain-panel lp-curtain-panel-${panel}`}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: curtain === 'out' ? 0 : 1 }}
              transition={{
                duration: reduceMotion ? 0.01 : 0.44,
                ease: EASE_IN_OUT,
                delay: reduceMotion ? 0 : curtain === 'out' ? panel * 0.05 : (3 - panel) * 0.04,
              }}
              style={{ transformOrigin: curtain === 'out' ? 'top center' : 'bottom center' }}
            />
          ))}
          <motion.span
            className="lp-curtain-mark"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: curtain === 'out' ? 0 : 1, scale: 1 }}
            transition={{ duration: reduceMotion ? 0.01 : 0.28, delay: curtain === 'in' && !reduceMotion ? 0.16 : 0 }}
          >
            B
          </motion.span>
        </div>
      )}
    </MotionConfig>
  );
}

createRoot(document.getElementById('root')).render(<App />);
