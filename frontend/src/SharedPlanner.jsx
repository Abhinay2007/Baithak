import React, { useEffect, useState } from 'react';

export default function SharedPlanner({ apiBase, planId, children }) {
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    async function load() {
      try {
        const response = await fetch(`${apiBase}/plans/${encodeURIComponent(planId)}`, { signal: controller.signal });
        if (response.status === 404) {
          setState({ status: 'missing' });
          return;
        }
        if (!response.ok) throw new Error('Could not load this shared plan. Please try again later.');
        const plan = await response.json();
        if (!Array.isArray(plan.guests) || !Array.isArray(plan.tables) || !Array.isArray(plan.assignment)) {
          throw new Error('This shared plan has an unexpected format.');
        }
        setState({ status: 'ready', plan });
      } catch (error) {
        if (error.name !== 'AbortError') setState({ status: 'error', message: error.message });
      }
    }
    load();
    return () => controller.abort();
  }, [apiBase, planId]);

  if (state.status === 'ready') return children(state.plan);
  return (
    <main className="shared-plan-message panel" role={state.status === 'loading' ? 'status' : 'alert'}>
      <h1>{state.status === 'loading' ? 'Loading shared plan…' : 'Shared plan unavailable'}</h1>
      {state.status === 'missing' && <p>This plan was not found. Check the link or ask the host for a new one.</p>}
      {state.status === 'error' && <p>{state.message}</p>}
      {state.status !== 'loading' && <a className="button button-secondary" href="/">Back to Baithak</a>}
    </main>
  );
}
