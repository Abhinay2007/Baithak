import React, { useEffect, useRef, useState } from 'react';

export default function SeatingReport({ apiBase, plan }) {
  const [report, setReport] = useState('');
  const [completionId, setCompletionId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  async function generateReport() {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError('');
    setReport('');
    setCompletionId('');
    try {
      const response = await fetch(`${apiBase}/seating-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(plan),
        signal: controller.signal,
      });
      const body = await response.text();
      if (!response.ok) {
        let detail = body;
        try {
          const problem = JSON.parse(body);
          detail = problem.detail || problem.message || body;
        } catch {
          // The server may return a plain text error.
        }
        throw new Error(detail || `Report request failed (${response.status}).`);
      }
      if (!body.trim()) throw new Error('The report was empty. Please try again.');
      setReport(body.trim());
      setCompletionId(response.headers.get('X-Sarvam-Completion-Id') || '');
    } catch (failure) {
      if (failure.name !== 'AbortError') setError(failure.message || 'Could not generate the report.');
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <section className="seating-report panel" aria-labelledby="seating-report-title">
      <div className="panel-heading">
        <div>
          <span className="step-label">Host report</span>
          <h2 id="seating-report-title">Seating report</h2>
        </div>
        <button className="button button-secondary" type="button" onClick={generateReport} disabled={busy}>
          {busy ? 'Generating report…' : 'Generate seating report'}
        </button>
      </div>
      <p className="report-description">Generate a written summary from this plan using Sarvam AI.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      {report && <div className="report-text" role="status">{report}</div>}
      {completionId && <p className="report-description">Sarvam completion ID · {completionId}</p>}
    </section>
  );
}
