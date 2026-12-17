import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from 'd3-force';

const DEFAULT_WIDTH = 1080;
const BASE_HEIGHT = { desktop: 270, compact: 300 };
const TABLE_COLOURS = ['#e3a45d', '#e17c5e', '#7cb7a4', '#e5c169', '#c79bd6', '#6fb1c7', '#eb9b87', '#a2c47b'];
const EMPTY_IDS = [];

const ZONE_LABELS = {
  'wheelchair-accessible': 'Wheelchair accessible',
  warm: 'Warm zone',
  'near-door': 'Near door',
};

function colourFor(tableId) {
  if (!tableId) return '#b9b1a5';
  let hash = 0;
  for (let i = 0; i < tableId.length; i += 1) hash = ((hash << 5) - hash + tableId.charCodeAt(i)) | 0;
  return TABLE_COLOURS[Math.abs(hash) % TABLE_COLOURS.length];
}

function tableLabel(tableId) {
  return (tableId || '').replace(/^table-/, 'Table ');
}

function zoneLabel(zoneTag) {
  if (!zoneTag) return '';
  if (ZONE_LABELS[zoneTag]) return ZONE_LABELS[zoneTag];
  const text = zoneTag.replace(/[-_]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function cardMetrics(cardWidth, compact) {
  const pad = compact ? 10 : 12;
  const footer = 16;
  const header = cardWidth < 104 ? 34 : (compact ? 44 : 43);
  const slot = compact ? 31 : 30;
  const minCardHeight = compact ? 146 : 136;
  return { pad, footer, header, slot, minCardHeight };
}

function tableLayout(tables, activeTableIds, width, compact, counts) {
  const activeIds = new Set(activeTableIds);
  const activeTables = tables.filter((table) => activeIds.has(table.id));
  const count = activeTables.length;
  const gap = compact ? 10 : 14;
  const sidePadding = compact ? 14 : 24;
  let cardWidth;

  if (compact) {
    cardWidth = count > 16 ? 72 : count > 6 ? 94 : count > 4 ? 110 : Math.min(158, (width - sidePadding * 2 - gap) / 2);
  } else {
    cardWidth = count > 16 ? 98 : count > 6 ? 132 : count > 4 ? 154 : 184;
  }

  const maxColumns = Math.max(1, Math.floor((width - sidePadding * 2 + gap) / (cardWidth + gap)));
  const columns = Math.max(1, Math.min(count || 1, maxColumns,
    Math.ceil(Math.sqrt((count || 1) * (compact ? 1.15 : 2.15)))));

  const cards = activeTables.map((table, index) => {
    const metrics = cardMetrics(cardWidth, compact);
    const assigned = counts.get(table.id) || 0;
    const usableWidth = cardWidth - metrics.pad * 2;
    const cols = Math.max(1, Math.floor(usableWidth / metrics.slot));
    const rows = Math.ceil(Math.max(assigned, 1) / cols);
    const cardHeight = Math.max(
      metrics.minCardHeight,
      metrics.header + metrics.footer + rows * metrics.slot + metrics.pad,
    );
    return { table, index, cardHeight, ...metrics };
  });

  const rowCount = Math.max(1, Math.ceil((count || 1) / columns));
  const rowHeights = Array.from({ length: rowCount }, () => (compact ? 146 : 136));
  cards.forEach((card) => {
    const row = Math.floor(card.index / columns);
    rowHeights[row] = Math.max(rowHeights[row], card.cardHeight);
  });

  const topPad = compact ? 12 : 12;
  const bottomPad = compact ? 16 : 24;
  const rowGap = compact ? 12 : 16;
  const totalContent = rowHeights.reduce((sum, item) => sum + item, 0) + (rowCount - 1) * rowGap;
  const minTotalHeight = BASE_HEIGHT[compact ? 'compact' : 'desktop'];
  const height = Math.max(minTotalHeight, totalContent + topPad + bottomPad);
  const startY = Math.max(topPad, (height - totalContent) / 2);

  const rowTops = [];
  let cursor = startY;
  for (let row = 0; row < rowCount; row += 1) {
    rowTops.push(cursor);
    cursor += rowHeights[row] + rowGap;
  }

  const centres = new Map();
  cards.forEach((card) => {
    const row = Math.floor(card.index / columns);
    const column = card.index % columns;
    const rowItems = Math.min(columns, count - row * columns);
    const sideMargin = cardWidth / 2 + sidePadding;
    const spacing = rowItems > 1 ? (width - sideMargin * 2) / (rowItems - 1) : 0;
    const x = rowItems > 1 ? sideMargin + column * spacing : width / 2;
    const y = rowTops[row] + rowHeights[row] / 2;
    const left = x - cardWidth / 2;
    const right = x + cardWidth / 2;
    const top = y - card.cardHeight / 2;
    const bottom = y + card.cardHeight / 2;
    const nodeTop = top + card.header;
    const nodeBottom = bottom - card.footer;
    centres.set(card.table.id, {
      x,
      y,
      nodeY: (nodeTop + nodeBottom) / 2,
      left,
      right,
      top,
      bottom,
      cardWidth,
      cardHeight: card.cardHeight,
      header: card.header,
      footer: card.footer,
    });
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

function startingPoint(index, width, height) {
  const angle = index * 2.399963229728653;
  const radius = 24 + Math.sqrt(index + 1) * 13;
  return {
    x: width / 2 + Math.cos(angle) * Math.min(radius, width * 0.22),
    y: height / 2 + Math.sin(angle) * Math.min(radius * 0.62, height * 0.3),
  };
}

function initials(name) {
  return (name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function edgeKey(edge) {
  return `${edge.kind}:${edge.source}:${edge.target}`;
}

function edgePath(source, target) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.5) return '';
  const sameTable = source.tableId && source.tableId === target.tableId;
  if (sameTable) {
    return `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} L ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
  }
  const bend = Math.min(distance * 0.09, 22);
  const midX = (source.x + target.x) / 2 - (dy / distance) * bend;
  const midY = (source.y + target.y) / 2 + (dx / distance) * bend;
  return `M ${source.x.toFixed(1)} ${source.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
}

function clampNodeToBounds(node) {
  const bounds = node.bounds;
  if (!bounds) return;
  if (node.x < bounds.minX) {
    node.x = bounds.minX;
    node.vx = (node.vx || 0) * -0.25;
  } else if (node.x > bounds.maxX) {
    node.x = bounds.maxX;
    node.vx = (node.vx || 0) * -0.25;
  }
  if (node.y < bounds.minY) {
    node.y = bounds.minY;
    node.vy = (node.vy || 0) * -0.25;
  } else if (node.y > bounds.maxY) {
    node.y = bounds.maxY;
    node.vy = (node.vy || 0) * -0.25;
  }
  if (node.fx != null) node.fx = Math.min(Math.max(node.fx, bounds.minX), bounds.maxX);
  if (node.fy != null) node.fy = Math.min(Math.max(node.fy, bounds.minY), bounds.maxY);
}

function separateNodes(nodes, radius) {
  const minDistance = radius * 2 + 1.5;
  const maxPasses = nodes.length > 150 ? 1 : 5;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let adjusted = false;
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        if (distance >= minDistance) continue;
        if (distance < 0.01) {
          dx = (i + j) % 2 === 0 ? 1 : -1;
          dy = ((i * 3 + j) % 5) - 2 || 0.6;
          distance = Math.hypot(dx, dy);
        }
        const aPinned = a.fx != null && a.fy != null;
        const bPinned = b.fx != null && b.fy != null;
        if (aPinned && bPinned) continue;
        const push = (minDistance - distance) / 2 + 0.12;
        const ux = dx / distance;
        const uy = dy / distance;
        const shareA = aPinned ? 0 : (bPinned ? 2 : 1);
        const shareB = bPinned ? 0 : (aPinned ? 2 : 1);
        a.x -= ux * push * shareA;
        a.y -= uy * push * shareA;
        b.x += ux * push * shareB;
        b.y += uy * push * shareB;
        clampNodeToBounds(a);
        clampNodeToBounds(b);
        adjusted = true;
      }
    }
    if (!adjusted) break;
  }
}

export default function ForceGraph({ guests, tables, assignment, resolveRevision = 0, movedIds = EMPTY_IDS }) {
  const wrapRef = useRef(null);
  const previousNodes = useRef([]);
  const simulationRef = useRef(null);
  const [positions, setPositions] = useState([]);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [hoverId, setHoverId] = useState(null);
  const [pinnedId, setPinnedId] = useState(null);
  const hasGuests = guests.length > 0;
  const compact = width < 640;
  const nodeRadius = compact ? 12 : 11;
  const cardPad = compact ? 10 : 12;

  const edges = useMemo(() => relationshipEdges(guests), [guests]);
  const guestById = useMemo(() => new Map(guests.map((guest) => [guest.id, guest])), [guests]);
  const tableById = useMemo(() => new Map(tables.map((table) => [table.id, table])), [tables]);
  const assignmentByGuest = useMemo(
    () => new Map((assignment || []).map((item) => [item.guestId, item.tableId])),
    [assignment],
  );
  const activeTableIds = useMemo(() => [...new Set(assignmentByGuest.values())], [assignmentByGuest]);
  const tableCounts = useMemo(() => {
    const counts = new Map();
    assignmentByGuest.forEach((tableId) => counts.set(tableId, (counts.get(tableId) || 0) + 1));
    return counts;
  }, [assignmentByGuest]);
  const layout = useMemo(
    () => tableLayout(tables, activeTableIds, width, compact, tableCounts),
    [tables, activeTableIds, width, compact, tableCounts],
  );
  const { centres, height } = layout;
  const movedSet = useMemo(() => new Set(movedIds || []), [movedIds]);

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return undefined;
    const measure = () => {
      const nextWidth = Math.max(280, Math.round(element.clientWidth));
      setWidth((current) => (Math.abs(current - nextWidth) > 1 ? nextWidth : current));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasGuests]);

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
    const canvasBounds = {
      minX: cardPad + nodeRadius,
      maxX: width - cardPad - nodeRadius,
      minY: cardPad + nodeRadius,
      maxY: height - cardPad - nodeRadius,
    };
    const boundsFor = (tableId) => {
      const centre = tableId ? centres.get(tableId) : null;
      if (!centre) return canvasBounds;
      return {
        minX: centre.left + cardPad + nodeRadius,
        maxX: centre.right - cardPad - nodeRadius,
        minY: centre.top + centre.header + nodeRadius + 2,
        maxY: centre.bottom - centre.footer - nodeRadius - 2,
      };
    };

    const nodes = guests.map((guest, index) => {
      const prior = priorById.get(guest.id);
      const node = prior || { ...startingPoint(index, width, height) };
      const tableId = assignmentByGuest.get(guest.id) || null;
      const centre = tableId ? centres.get(tableId) : null;
      node.id = guest.id;
      node.name = guest.name;
      node.household = guest.household;
      node.tableId = tableId;
      node.bounds = boundsFor(tableId);
      node.targetX = centre ? centre.x : width / 2;
      node.targetY = centre ? centre.nodeY : height / 2;
      node.moving = false;

      if (isResolvePass && assignment) {
        if (movedSet.has(guest.id)) {
          node.fx = null;
          node.fy = null;
          node.moving = true;
        } else if (prior) {
          node.fx = prior.x;
          node.fy = prior.y;
        } else {
          node.fx = null;
          node.fy = null;
          node.moving = true;
        }
      } else if (assignment) {
        node.fx = null;
        node.fy = null;
        node.moving = true;
      } else {
        node.fx = null;
        node.fy = null;
      }
      clampNodeToBounds(node);
      return node;
    });

    const links = edges.map((edge) => ({ ...edge }));
    const simulation = forceSimulation(nodes)
      .force('charge', forceManyBody().strength((node) => (node.tableId ? -10 : -18)))
      .force('collision', forceCollide(nodeRadius + 3.5).strength(0.95).iterations(3))
      .force('x', forceX((node) => node.targetX).strength((node) => {
        if (!node.tableId) return 0.05;
        return node.moving ? 0.26 : 0.14;
      }))
      .force('y', forceY((node) => node.targetY).strength((node) => {
        if (!node.tableId) return 0.05;
        return node.moving ? 0.26 : 0.14;
      }))
      .force('links', forceLink(links)
        .id((node) => node.id)
        .distance((edge) => (edge.kind === 'avoid' ? 64 : 30))
        .strength((edge) => {
          const sourceTable = edge.source?.tableId;
          const targetTable = edge.target?.tableId;
          if (sourceTable && targetTable && sourceTable !== targetTable) return 0.015;
          return edge.kind === 'avoid' ? 0.18 : 0.13;
        }))
      .alpha(assignment ? 0.92 : 0.58)
      .alphaDecay(0.07)
      .alphaMin(0.01)
      .velocityDecay(0.38);

    simulationRef.current = simulation;
    previousNodes.current = nodes;

    const capture = () => nodes.map((node) => ({
      id: node.id,
      x: node.x,
      y: node.y,
      name: node.name,
      tableId: node.tableId,
      moving: node.moving,
    }));

    if (reduceMotion) {
      simulation.stop();
      for (let step = 0; step < 140; step += 1) {
        simulation.tick();
        nodes.forEach(clampNodeToBounds);
        separateNodes(nodes, nodeRadius);
      }
      nodes.forEach((node) => { node.moving = false; });
      setPositions(capture());
      return () => {
        simulation.stop();
      };
    }

    simulation.on('tick', () => {
      nodes.forEach(clampNodeToBounds);
      separateNodes(nodes, nodeRadius);
      setPositions(capture());
    });
    simulation.on('end', () => {
      nodes.forEach(clampNodeToBounds);
      separateNodes(nodes, nodeRadius);
      nodes.forEach((node) => { node.moving = false; });
      setPositions(capture());
    });
    nodes.forEach(clampNodeToBounds);
    setPositions(capture());

    return () => {
      simulation.stop();
      simulation.on('tick', null);
      simulation.on('end', null);
    };
  }, [guests, tables, edges, assignment, assignmentByGuest, centres, height, width, resolveRevision, movedSet, compact, nodeRadius, cardPad]);

  const positionById = useMemo(() => new Map(positions.map((node) => [node.id, node])), [positions]);
  const activeId = hoverId || pinnedId;
  const activeGuest = activeId ? guestById.get(activeId) : null;

  const linkedIds = useMemo(() => {
    if (!activeId) return null;
    const ids = new Set([activeId]);
    edges.forEach((edge) => {
      if (edge.source === activeId) ids.add(edge.target);
      if (edge.target === activeId) ids.add(edge.source);
    });
    return ids;
  }, [activeId, edges]);

  const linkedEdgeKeys = useMemo(() => {
    if (!activeId) return null;
    const ids = new Set();
    edges.forEach((edge) => {
      if (edge.source === activeId || edge.target === activeId) ids.add(edgeKey(edge));
    });
    return ids;
  }, [activeId, edges]);

  const relationsByGuest = useMemo(() => {
    const relations = new Map();
    const add = (guestId, kind, otherId) => {
      if (!guestById.has(otherId) || guestId === otherId) return;
      if (!relations.has(guestId)) relations.set(guestId, { together: [], avoid: [] });
      const bucket = relations.get(guestId)[kind];
      if (!bucket.includes(otherId)) bucket.push(otherId);
    };
    edges.forEach((edge) => {
      const kind = edge.kind === 'avoid' ? 'avoid' : 'together';
      add(edge.source, kind, edge.target);
      add(edge.target, kind, edge.source);
    });
    return relations;
  }, [edges, guestById]);

  const activeRelations = useMemo(() => {
    if (!activeGuest) return null;
    const raw = relationsByGuest.get(activeGuest.id) || { together: [], avoid: [] };
    const resolve = (ids) => ids.map((id) => guestById.get(id)?.name).filter(Boolean);
    return {
      together: resolve(raw.together),
      avoid: resolve(raw.avoid),
    };
  }, [activeGuest, relationsByGuest, guestById]);

  const crossEdges = useMemo(() => edges.filter((edge) => {
    const sourceTable = assignmentByGuest.get(edge.source);
    const targetTable = assignmentByGuest.get(edge.target);
    return Boolean(sourceTable && targetTable && sourceTable !== targetTable);
  }), [edges, assignmentByGuest]);
  const localEdges = useMemo(() => edges.filter((edge) => {
    const sourceTable = assignmentByGuest.get(edge.source);
    const targetTable = assignmentByGuest.get(edge.target);
    return !(sourceTable && targetTable && sourceTable !== targetTable);
  }), [edges, assignmentByGuest]);

  const renderEdge = (edge, forceOnTop = false) => {
    const source = positionById.get(edge.source);
    const target = positionById.get(edge.target);
    if (!source || !target) return null;
    const key = edgeKey(edge);
    const isActive = linkedEdgeKeys ? linkedEdgeKeys.has(key) : false;
    const isMuted = Boolean(activeId) && !isActive;
    if (!forceOnTop && isActive && crossEdges.includes(edge)) return null;
    return (
      <path
        key={`${forceOnTop ? 'top-' : ''}${key}`}
        d={edgePath(source, target)}
        className={`graph-edge ${edge.kind}${isActive ? ' is-active' : ''}${isMuted ? ' is-muted' : ''}`}
      />
    );
  };

  if (guests.length === 0) {
    return <div className="graph-empty">Import guests to see their seating relationships.</div>;
  }

  const activeTable = activeGuest ? tableById.get(assignmentByGuest.get(activeGuest.id)) : null;
  const activeTableId = activeGuest ? assignmentByGuest.get(activeGuest.id) : null;
  const showInitials = guests.length <= 80;

  return (
    <>
      <div className="graph-canvas-wrap" ref={wrapRef}>
        <svg
          className={`relationship-graph${showInitials ? ' has-initials' : ''}${compact ? ' is-compact' : ''}`}
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={`Relationship graph with ${guests.length} guests and ${edges.length} seating rules`}
          onClick={() => setPinnedId(null)}
        >
          <defs>
            <filter id="node-shadow" x="-100%" y="-100%" width="300%" height="300%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.4" floodColor="#020a08" floodOpacity=".5" />
            </filter>
          </defs>

          <g className="graph-edges graph-edges-cross" aria-hidden="true">
            {crossEdges.map((edge) => renderEdge(edge))}
          </g>

          {assignment && [...tableCounts.entries()].map(([tableId, count]) => {
            const centre = centres.get(tableId);
            if (!centre) return null;
            const table = tableById.get(tableId);
            const colour = colourFor(tableId);
            const widthAvailable = centre.cardWidth - cardPad * 2;
            const zone = zoneLabel(table?.zoneTag);
            const capacity = table?.capacity;
            const fillRatio = capacity > 0 ? Math.min(count / capacity, 1) : 0;
            const showZone = centre.header >= 40 && zone;
            const isTight = centre.cardWidth < 112;
            const displayName = centre.cardWidth < 92 ? tableLabel(tableId).replace('Table ', 'T') : tableLabel(tableId);
            return (
              <g key={`table-${tableId}`} className={`graph-table-cluster${isTight ? ' is-tight' : ''}`} data-table-id={tableId}>
                <title>{`${tableLabel(tableId)} · ${count} of ${capacity ?? '—'} seats filled${zone ? ` · ${zone}` : ''}`}</title>
                <rect
                  className="cluster-base"
                  x={centre.left}
                  y={centre.top}
                  width={centre.cardWidth}
                  height={centre.cardHeight}
                  rx={compact ? 17 : 19}
                />
                <rect
                  className="cluster-bg"
                  x={centre.left}
                  y={centre.top}
                  width={centre.cardWidth}
                  height={centre.cardHeight}
                  rx={compact ? 17 : 19}
                  fill={colour}
                  stroke={colour}
                />
                <circle
                  cx={centre.left + cardPad + 4}
                  cy={centre.top + (compact ? 20 : 19.5)}
                  r="3.6"
                  fill={colour}
                />
                <text
                  x={centre.left + cardPad + 13}
                  y={centre.top + (compact ? 24 : 23.5)}
                  className="cluster-name"
                >
                  {displayName}
                </text>
                <text
                  x={centre.right - cardPad}
                  y={centre.top + (compact ? 24 : 23.5)}
                  textAnchor="end"
                  className="cluster-count"
                >
                  {count} / {capacity ?? '—'}
                </text>
                {showZone && (
                  <text
                    x={centre.left + cardPad + 13}
                    y={centre.top + (compact ? 39 : 38)}
                    className="cluster-zone"
                  >
                    {zone}
                  </text>
                )}
                <rect
                  className="cluster-progress-track"
                  x={centre.left + cardPad}
                  y={centre.bottom - 11}
                  width={widthAvailable}
                  height="3"
                  rx="1.5"
                />
                <rect
                  x={centre.left + cardPad}
                  y={centre.bottom - 11}
                  width={Math.max(0, widthAvailable * fillRatio)}
                  height="3"
                  rx="1.5"
                  fill={colour}
                  fillOpacity=".9"
                />
              </g>
            );
          })}

          <g className="graph-edges graph-edges-local" aria-hidden="true">
            {localEdges.map((edge) => renderEdge(edge))}
          </g>

          {activeId && (
            <g className="graph-edges graph-edges-active" aria-hidden="true">
              {crossEdges.filter((edge) => linkedEdgeKeys?.has(edgeKey(edge))).map((edge) => renderEdge(edge, true))}
            </g>
          )}

          <g className="graph-nodes">
            {positions.map((node) => {
              const guest = guestById.get(node.id);
              const isActive = activeId === node.id;
              const isRelated = linkedIds ? linkedIds.has(node.id) : false;
              const isMuted = Boolean(activeId) && !isRelated;
              const table = node.tableId ? tableById.get(node.tableId) : null;
              const relationCounts = relationsByGuest.get(node.id);
              const relationSummary = relationCounts
                ? [
                  relationCounts.together.length ? `must sit with ${relationCounts.together.length}` : null,
                  relationCounts.avoid.length ? `keeps apart from ${relationCounts.avoid.length}` : null,
                ].filter(Boolean).join(', ')
                : '';
              const label = `${node.name}${guest?.household ? `, ${guest.household}` : ''}${node.tableId ? `, seated at ${tableLabel(node.tableId)}` : ', not seated'}${relationSummary ? `, ${relationSummary}` : ''}`;
              return (
                <g
                  key={node.id}
                  data-guest-id={node.id}
                  data-table-id={node.tableId || ''}
                  tabIndex={0}
                  role="img"
                  aria-label={label}
                  className={`guest-node-group${node.moving ? ' is-moving' : ''}${isActive ? ' is-active' : ''}${isRelated ? ' is-related' : ''}${isMuted ? ' is-muted' : ''}`}
                  onPointerEnter={() => setHoverId(node.id)}
                  onPointerLeave={() => setHoverId((current) => (current === node.id ? null : current))}
                  onFocus={() => setHoverId(node.id)}
                  onBlur={() => setHoverId((current) => (current === node.id ? null : current))}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPinnedId((current) => (current === node.id ? null : node.id));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setPinnedId((current) => (current === node.id ? null : node.id));
                    } else if (event.key === 'Escape') {
                      setPinnedId(null);
                      setHoverId(null);
                      event.currentTarget.blur();
                    }
                  }}
                >
                  <title>{`${node.name}${table ? ` · ${tableLabel(node.tableId)} · ${zoneLabel(table.zoneTag)}` : ''}`}</title>
                  <circle
                    className="guest-focus-ring"
                    cx={node.x}
                    cy={node.y}
                    r={nodeRadius + 4.5}
                  />
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={nodeRadius}
                    fill={colourFor(node.tableId)}
                    className="guest-node"
                    filter="url(#node-shadow)"
                  />
                  {showInitials && (
                    <text
                      x={node.x}
                      y={node.y + nodeRadius * 0.3}
                      textAnchor="middle"
                      className="guest-initials"
                      aria-hidden="true"
                    >
                      {initials(node.name)}
                    </text>
                  )}
                  <circle
                    className="guest-hit"
                    cx={node.x}
                    cy={node.y}
                    r={nodeRadius + 5}
                    fill="transparent"
                  />
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div className={`graph-inspector${activeGuest ? ' is-active' : ''}`} aria-live="polite">
        {activeGuest && activeRelations ? (
          <>
            <span
              className="inspector-avatar"
              style={{ background: colourFor(activeTableId) }}
              aria-hidden="true"
            >
              {initials(activeGuest.name)}
            </span>
            <div className="inspector-body">
              <div className="inspector-title">
                <strong>{activeGuest.name}</strong>
                {activeGuest.household && <span className="inspector-household">{activeGuest.household}</span>}
                {activeGuest.wheelchairAccess && <span className="inspector-badge">Wheelchair access</span>}
              </div>
              <div className="inspector-meta">
                <span className="inspector-seat">
                  {activeTableId
                    ? `${tableLabel(activeTableId)}${activeTable?.zoneTag ? ` · ${zoneLabel(activeTable.zoneTag)}` : ''}`
                    : 'Not seated yet'}
                </span>
                {activeGuest.avoidZone && (
                  <span className="inspector-avoid-zone">Avoids {zoneLabel(activeGuest.avoidZone)}</span>
                )}
              </div>
              <div className="inspector-rules">
                {activeRelations.together.length > 0 && (
                  <span className="inspector-chip together">
                    <i aria-hidden="true" />Sits with {activeRelations.together.join(', ')}
                  </span>
                )}
                {activeRelations.avoid.length > 0 && (
                  <span className="inspector-chip avoid">
                    <i aria-hidden="true" />Apart from {activeRelations.avoid.join(', ')}
                  </span>
                )}
                {activeRelations.together.length === 0 && activeRelations.avoid.length === 0 && (
                  <span className="inspector-empty">No relationship rules linked to this guest.</span>
                )}
              </div>
            </div>
          </>
        ) : (
          <p className="inspector-hint">
            <span className="inspector-hint-dot" aria-hidden="true" />
            Hover, focus or tap a guest dot to inspect their household, table and relationship rules.
          </p>
        )}
      </div>
    </>
  );
}
