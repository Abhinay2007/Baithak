import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from 'd3-force';

const WIDTH = 1080;
const BASE_HEIGHT = 270;
const TABLE_COLOURS = ['#b95d35', '#547a66', '#6e7fa2', '#b28a3e', '#896b91', '#4f8991', '#9b6858', '#74824d'];
const EMPTY_IDS = [];

function colourFor(tableId) {
  if (!tableId) return '#9ba39d';
  let hash = 0;
  for (let i = 0; i < tableId.length; i += 1) hash = ((hash << 5) - hash + tableId.charCodeAt(i)) | 0;
  return TABLE_COLOURS[Math.abs(hash) % TABLE_COLOURS.length];
}

function tableLayout(tables, activeTableIds) {
  const activeIds = new Set(activeTableIds);
  const activeTables = tables.filter((table) => activeIds.has(table.id));
  const count = activeTables.length;
  const cardWidth = count > 16 ? 96 : count > 6 ? 128 : 176;
  const maxColumns = Math.max(1, Math.floor((WIDTH - 160) / (cardWidth + 12)));
  const columns = Math.max(1, Math.min(count || 1, maxColumns,
    Math.ceil(Math.sqrt((count || 1) * 2.15))));
  const rows = Math.ceil((count || 1) / columns);
  const height = Math.max(BASE_HEIGHT, rows * 168 + 56);
  const centres = new Map();

  activeTables.forEach((table, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const rowItems = Math.min(columns, count - row * columns);
    const sideMargin = cardWidth / 2 + 24;
    const spacing = rowItems > 1 ? (WIDTH - sideMargin * 2) / (rowItems - 1) : 0;
    const x = rowItems > 1 ? sideMargin + column * spacing : WIDTH / 2;
    const y = rows === 1 ? height / 2 : 70 + row * 168;
    centres.set(table.id, { x, y, cardWidth });
  });
  return { centres, height };
}

function relationshipEdges(guests) {
  const guestIds = new Set(guests.map((guest) => guest.id));
  const edges = new Map();
  guests.forEach((guest) => {
    for (const [kind, ids] of [['avoid', guest.avoid], ['together', guest.mustSitWith]]) {
      for (const otherId of ids || []) {
        if (!guestIds.has(otherId) || guest.id === otherId) continue;
        const first = guest.id < otherId ? guest.id : otherId;
        const second = guest.id < otherId ? otherId : guest.id;
        edges.set(`${kind}:${first}:${second}`, { source: first, target: second, kind });
      }
    }
  });
  return [...edges.values()];
}

function startingPoint(index, height) {
  const angle = index * 2.399963229728653;
  const radius = 24 + Math.sqrt(index + 1) * 13;
  return {
    x: WIDTH / 2 + Math.cos(angle) * Math.min(radius, 235),
    y: height / 2 + Math.sin(angle) * Math.min(radius * .62, 145),
  };
}

function initials(name) {
  return (name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export default function ForceGraph({ guests, tables, assignment, resolveRevision = 0, movedIds = EMPTY_IDS }) {
  const previousNodes = useRef([]);
  const simulationRef = useRef(null);
  const [positions, setPositions] = useState([]);
  const edges = useMemo(() => relationshipEdges(guests), [guests]);
  const assignmentByGuest = useMemo(
    () => new Map((assignment || []).map((item) => [item.guestId, item.tableId])),
    [assignment],
  );
  const activeTableIds = useMemo(() => [...new Set(assignmentByGuest.values())], [assignmentByGuest]);
  const layout = useMemo(() => tableLayout(tables, activeTableIds), [tables, activeTableIds]);
  const { centres, height } = layout;
  const movedSet = useMemo(() => new Set(movedIds || []), [movedIds]);

  useEffect(() => {
    if (guests.length === 0) {
      previousNodes.current = [];
      setPositions([]);
      return undefined;
    }

    simulationRef.current?.stop();
    const priorById = new Map(previousNodes.current.map((node) => [node.id, node]));
    const isResolvePass = resolveRevision > 0;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nodes = guests.map((guest, index) => {
      const prior = priorById.get(guest.id);
      const node = prior || { ...startingPoint(index, height) };
      const tableId = assignmentByGuest.get(guest.id) || null;
      const target = tableId ? centres.get(tableId) : null;
      node.id = guest.id;
      node.name = guest.name;
      node.household = guest.household;
      node.tableId = tableId;
      node.targetX = target?.x ?? WIDTH / 2;
      node.targetY = target?.y ?? height / 2;
      node.moving = false;

      if (isResolvePass && assignment) {
        if (movedSet.has(guest.id)) {
          node.fx = null;
          node.fy = null;
          node.moving = true;
        } else if (prior) {
          node.fx = prior.x;
          node.fy = prior.y;
        } else if (target) {
          const angle = (index + 1) * 2.399963229728653;
          node.x = target.x + Math.cos(angle) * 12;
          node.y = target.y + Math.sin(angle) * 12;
          node.fx = node.x;
          node.fy = node.y;
        }
      } else if (assignment) {
        node.fx = null;
        node.fy = null;
        node.moving = true;
      } else {
        node.fx = null;
        node.fy = null;
      }
      if (assignment && reduceMotion) {
        const angle = (index + 1) * 2.399963229728653;
        if (!isResolvePass || movedSet.has(guest.id) || !prior) {
          node.x = node.targetX + Math.cos(angle) * 12;
          node.y = node.targetY + Math.sin(angle) * 12;
        }
        node.fx = node.x;
        node.fy = node.y;
        node.moving = false;
      }
      return node;
    });

    if (assignment && reduceMotion) {
      previousNodes.current = nodes;
      setPositions(nodes.map((node) => ({
        id: node.id,
        x: node.x,
        y: node.y,
        name: node.name,
        tableId: node.tableId,
        moving: false,
      })));
      return () => {};
    }

    const links = edges.map((edge) => ({ ...edge }));
    const simulation = forceSimulation(nodes)
      .force('charge', forceManyBody().strength(-19))
      .force('collision', forceCollide(7.2).strength(.92).iterations(2))
      .force('x', forceX((node) => node.targetX).strength((node) => node.moving ? .16 : .025))
      .force('y', forceY((node) => node.targetY).strength((node) => node.moving ? .16 : .025))
      .force('links', forceLink(links)
        .id((node) => node.id)
        .distance((edge) => edge.kind === 'avoid' ? 72 : 32)
        .strength((edge) => edge.kind === 'avoid' ? .24 : .16))
      .alpha(assignment ? .92 : .58)
      .alphaDecay(.045)
      .velocityDecay(.35);

    simulationRef.current = simulation;
    previousNodes.current = nodes;
    const render = () => setPositions(nodes.map((node) => ({
      id: node.id,
      x: node.x,
      y: node.y,
      name: node.name,
      tableId: node.tableId,
      moving: node.moving,
    })));
    simulation.on('tick', render);
    render();

    return () => {
      simulation.stop();
      simulation.on('tick', null);
    };
  }, [guests, tables, edges, assignment, assignmentByGuest, centres, height, resolveRevision, movedSet]);

  const positionById = useMemo(() => new Map(positions.map((node) => [node.id, node])), [positions]);
  const tableCounts = useMemo(() => {
    const counts = new Map();
    assignmentByGuest.forEach((tableId) => counts.set(tableId, (counts.get(tableId) || 0) + 1));
    return counts;
  }, [assignmentByGuest]);

  if (guests.length === 0) {
    return <div className="graph-empty">Import guests to see their seating relationships.</div>;
  }

  return (
    <div className="graph-canvas-wrap">
      <svg className={`relationship-graph${guests.length <= 80 ? ' has-initials' : ''}`} viewBox={`0 0 ${WIDTH} ${height}`} role="img"
        aria-label={`Relationship graph with ${guests.length} guests and ${edges.length} seating rules`}>
        <defs>
          <filter id="node-shadow" x="-100%" y="-100%" width="300%" height="300%">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#28342f" floodOpacity=".16" />
          </filter>
        </defs>
        {assignment && [...tableCounts.entries()].map(([tableId, count]) => {
          const centre = centres.get(tableId);
          if (!centre) return null;
          const table = tables.find((item) => item.id === tableId);
          const clusterWidth = centre.cardWidth;
          const clusterHeight = 124;
          return (
            <g key={`table-${tableId}`} className="graph-table-cluster">
              <rect x={centre.x - clusterWidth / 2} y={centre.y - clusterHeight / 2}
                width={clusterWidth} height={clusterHeight} rx="22" fill={colourFor(tableId)}
                fillOpacity=".055" stroke={colourFor(tableId)} strokeOpacity=".2" />
              <rect x={centre.x - clusterWidth / 2 + 12} y={centre.y - clusterHeight / 2 + 12}
                width="7" height="7" rx="3.5" fill={colourFor(tableId)} />
              <text x={centre.x - clusterWidth / 2 + 27} y={centre.y - clusterHeight / 2 + 20}
                textAnchor="start" className="cluster-name">{tableId.replace('table-', 'Table ')}</text>
              <text x={centre.x + clusterWidth / 2 - 12} y={centre.y - clusterHeight / 2 + 20}
                textAnchor="end" className="cluster-count">{count} / {table?.capacity ?? '—'}</text>
            </g>
          );
        })}
        <g className="graph-edges">
          {edges.map((edge) => {
            const source = positionById.get(edge.source);
            const target = positionById.get(edge.target);
            if (!source || !target) return null;
            return <line key={`${edge.kind}:${edge.source}:${edge.target}`} x1={source.x} y1={source.y} x2={target.x} y2={target.y} className={`graph-edge ${edge.kind}`} />;
          })}
        </g>
        <g className="graph-nodes">
          {positions.map((node) => (
            <g key={node.id} data-guest-id={node.id} data-table-id={node.tableId || ''}
              className={`guest-node-group${node.moving ? ' is-moving' : ''}`}>
              <circle cx={node.x} cy={node.y} r="8.3" fill={colourFor(node.tableId)} className="guest-node" filter="url(#node-shadow)">
                <title>{node.name}{node.tableId ? ` · ${node.tableId.replace('table-', 'Table ')}` : ''}</title>
              </circle>
              {guests.length <= 80 && <text x={node.x} y={node.y + 2.5} textAnchor="middle" className="guest-initials" aria-hidden="true">{initials(node.name)}</text>}
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
