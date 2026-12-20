"use client";

import { useState } from "react";
import { eventTypes, sampleResults } from "@/lib/fixtures";

export default function ResultTable() {
  const [event, setEvent] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const results = sampleResults.filter((row) =>
    (!event || row.event === event) && (!from || row.date >= from) && (!to || row.date <= to)
  );

  return (
    <>
      <div className="filters">
        <label>Event<select value={event} onChange={(e) => setEvent(e.target.value)}><option value="">All events</option>{eventTypes.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label>From game date<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To game date<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <div className="card table-wrap">
        <table>
          <caption className="sr-only">Fictional example participation results</caption>
          <thead><tr><th scope="col">Game date</th><th scope="col">Event</th><th scope="col">Score</th><th scope="col">Status</th></tr></thead>
          <tbody>{results.map((row) => <tr key={`${row.date}-${row.event}`}><td>{row.date}</td><td>{row.event}</td><td>{row.score}</td><td className="status">{row.status}</td></tr>)}</tbody>
        </table>
        {results.length === 0 && <p className="empty" role="status">No sample results match these filters.</p>}
      </div>
    </>
  );
}
