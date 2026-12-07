import { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';

export default function AdminQRDisplay({ token, apiBase = '' }) {
  const [qrToken, setQrToken] = useState('');
  const [subject, setSubject] = useState('');
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');

  // Fetch a fresh rotating QR token every 10 seconds
  useEffect(() => {
    let active = true;

    const fetchQr = async () => {
      try {
        const res = await fetch(`${apiBase}/api/qr-token`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to generate QR');
        if (active) {
          setQrToken(data.token);
          setSubject(data.subject || 'Lecture Session');
          setError('');
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    };

    fetchQr();
    const interval = setInterval(fetchQr, 10000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [token, apiBase]);

  // Poll live attendance roster every 5 seconds
  useEffect(() => {
    let active = true;

    const fetchLogs = async () => {
      try {
        const res = await fetch(`${apiBase}/api/session-logs`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && active) setLogs(data);
      } catch {
        // Ignore transient polling errors
      }
    };

    fetchLogs();
    const logInterval = setInterval(fetchLogs, 5000);
    return () => {
      active = false;
      clearInterval(logInterval);
    };
  }, [token, apiBase]);

  return (
    <div style={{ textAlign: 'center', padding: '1rem', border: '1px solid #e5e7eb', borderRadius: 12 }}>
      <h2 style={{ marginBottom: 4 }}>Scan to Mark Attendance</h2>
      <p style={{ color: '#4b5563', fontSize: '0.9rem', marginBottom: '1.25rem' }}>
        {subject} — Code automatically refreshes every 10s to prevent proxy check-ins
      </p>

      {error && (
        <div style={{ background: '#fee2e2', color: '#b91c1c', padding: 10, borderRadius: 6, marginBottom: 12 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'inline-block', padding: 16, background: '#fff', borderRadius: 8, boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}>
        {qrToken ? <QRCodeSVG value={qrToken} size={240} level="M" /> : <p>Generating QR code...</p>}
      </div>

      {/* Live Attendance Table */}
      <div style={{ marginTop: '2rem', textAlign: 'left' }}>
        <h3 style={{ fontSize: '1rem', marginBottom: 8 }}>
          Live Checked-In Students ({logs.length})
        </h3>
        {logs.length === 0 ? (
          <p style={{ color: '#6b7280', fontSize: '0.9rem' }}>No students scanned yet.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5e7eb', textAlign: 'left' }}>
                <th style={{ padding: '8px 4px' }}>Name</th>
                <th style={{ padding: '8px 4px' }}>Roll No</th>
                <th style={{ padding: '8px 4px' }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((row, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '8px 4px' }}>{row.full_name}</td>
                  <td style={{ padding: '8px 4px' }}>{row.roll_number || '—'}</td>
                  <td style={{ padding: '8px 4px' }}>
                    {new Date(row.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}