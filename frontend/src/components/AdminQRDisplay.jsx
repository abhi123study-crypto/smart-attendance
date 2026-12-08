import { useEffect, useState, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';

export default function AdminQRDisplay({ token, apiBase = '' }) {
  const [qrToken, setQrToken] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [attendees, setAttendees] = useState([]);
  const [error, setError] = useState('');

  const fetchQrToken = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/qr-token`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate QR code');
      setQrToken(data.token);
      setSecondsLeft(30);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [token, apiBase]);

  const fetchAttendees = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/session-logs`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAttendees(data);
      }
    } catch {
      // Ignore transient network errors during live polling
    }
  }, [token, apiBase]);

  useEffect(() => {
    fetchQrToken();
    fetchAttendees();

    const qrInterval = setInterval(fetchQrToken, 30000);
    const logsInterval = setInterval(fetchAttendees, 4000);
    const countdownInterval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 30));
    }, 1000);

    return () => {
      clearInterval(qrInterval);
      clearInterval(logsInterval);
      clearInterval(countdownInterval);
    };
  }, [fetchQrToken, fetchAttendees]);

  return (
    <div style={{ textAlign: 'center', padding: '1.25rem' }}>
      <h2 style={{ marginBottom: 6 }}>Scan to Mark Attendance</h2>
      <p style={{ color: '#4b5563', fontSize: '0.95rem', marginBottom: 18 }}>
        Code automatically refreshes every 30s to prevent proxy check-ins
      </p>

      {error && (
        <div
          style={{
            background: '#fee2e2',
            color: '#991b1b',
            padding: '10px 14px',
            borderRadius: 8,
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      )}

      {qrToken ? (
        <div
          style={{
            display: 'inline-block',
            padding: 20,
            background: '#ffffff',
            borderRadius: 16,
            boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
            marginBottom: 12,
          }}
        >
          <QRCodeSVG value={qrToken} size={230} level="M" />
          <div style={{ marginTop: 10, fontSize: '0.85rem', color: '#2563eb', fontWeight: 600 }}>
            Refreshing in {secondsLeft}s
          </div>
        </div>
      ) : (
        <p style={{ color: '#6b7280', margin: '2rem 0' }}>Generating QR code...</p>
      )}

      <div style={{ marginTop: 24, textAlign: 'left', maxWidth: 420, marginInline: 'auto' }}>
        <h3 style={{ fontSize: '1rem', marginBottom: 10 }}>
          Live Checked-In Students ({attendees.length})
        </h3>
        {attendees.length === 0 ? (
          <p style={{ color: '#6b7280', fontSize: '0.9rem' }}>No students scanned yet.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {attendees.map((s, idx) => (
              <li
                key={idx}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  background: '#f9fafb',
                  border: '1px solid #e5e7eb',
                  borderRadius: 8,
                  marginBottom: 8,
                  fontSize: '0.9rem',
                }}
              >
                <span>
                  <strong>{s.full_name}</strong>
                  {s.roll_number ? ` (${s.roll_number})` : ''}
                </span>
                <span style={{ color: '#16a34a', fontWeight: 500 }}>
                  {new Date(s.scanned_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}