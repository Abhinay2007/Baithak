import React, { useEffect, useRef, useState } from 'react';

export default function SaveShare({ apiBase, plan, report }) {
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(null);

  useEffect(() => {
    setLink('');
    setStatus('');
    setError('');
    setBusy(false);
    return () => requestRef.current?.abort();
  }, [plan, report]);

  async function save() {
    if (requestRef.current && !requestRef.current.signal.aborted) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError('');
    setStatus('');
    setLink('');
    try {
      const response = await fetch(`${apiBase}/plans`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...plan, report: report || null }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => ({}));
        throw new Error(problem.detail || `Could not save the plan (${response.status}).`);
      }
      const { planId } = await response.json();
      if (!/^[A-Za-z0-9]{8}$/.test(planId)) throw new Error('The server returned an invalid plan link.');
      setLink(`${window.location.origin}/plan/${planId}`);
    } catch (failure) {
      if (failure.name !== 'AbortError') setError(failure.message || 'Could not save the plan.');
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setBusy(false);
      }
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus('Link copied.');
    } catch {
      setStatus('Copy the link from the field below.');
    }
  }

  return (
    <section className="seating-report panel share-panel" aria-labelledby="share-title">
      <div className="panel-heading">
        <div><span className="step-label">Share plan</span><h2 id="share-title">Save &amp; share</h2></div>
        <button className="button button-secondary" type="button" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save & share'}
        </button>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {link && (
        <div className="share-link">
          <label htmlFor="share-url">Shared plan link</label>
          <div><input id="share-url" value={link} readOnly onFocus={(event) => event.target.select()} />
            <button className="button button-secondary" type="button" onClick={copy}>Copy link</button></div>
          <p className="report-description" role="status">{status}</p>
        </div>
      )}
    </section>
  );
}
