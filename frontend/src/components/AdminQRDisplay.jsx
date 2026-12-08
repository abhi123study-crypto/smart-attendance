import { useEffect, useState, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';

export default function AdminQRDisplay({ token, apiBase = '' }) {
  const [classNameInput, setClassNameInput] = useState('');
  const [activeSubject, setActiveSubject] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [isStarting, setIsStarting] = useState(false);

  const [stats, setStats] = useState({
    totalStudents: 0,
    presentCount: 0,
    remainingCount: 0,
    presentStudents: [],
    remainingStudents: [],
  });
  const [rosterTab, setRosterTab] = useState('present'); // 'present' | 'remaining'
  const [error, setError] = useState('');

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/session-logs`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setStats({
        totalStudents: data.totalStudents ?? 0,
        presentCount: data.presentCount ?? 0,
        remainingCount: data.remainingCount ?? 0,
        presentStudents: data.presentStudents ?? [],
        remainingStudents: data.remainingStudents ?? [],
      });
      if (data.activeSession?.subject) {
        setActiveSubject(data.activeSession.subject);
      }
    } catch {
      // Ignore transient network errors during background polling
    }
  }, [token, apiBase]);

  const refreshQrToken = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/qr-token`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to refresh QR code');
      if (data.active && data.token) {
        setQrToken(data.token);
        setActiveSubject(data.subject || '');
        setSecondsLeft(30);
      } else {
        setQrToken('');
        setActiveSubject('');
      }
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [token, apiBase]);

  useEffect(() => {
    fetchStats();
    refreshQrToken();

    const statsInterval = setInterval(fetchStats, 4000);
    return () => clearInterval(statsInterval);
  }, [fetchStats, refreshQrToken]);

  useEffect(() => {
    if (!qrToken) return;

    const qrInterval = setInterval(refreshQrToken, 30000);
    const countdownInterval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 30));
    }, 1000);

    return () => {
      clearInterval(qrInterval);
      clearInterval(countdownInterval);
    };
  }, [qrToken, refreshQrToken]);

  const handleStartClass = async (e) => {
    e.preventDefault();
    const trimmed = classNameInput.trim();
    if (!trimmed) {
      setError('Please enter a class or subject name first.');
      return;
    }
    setIsStarting(true);
    setError('');
    try {
      const res = await fetch(`${apiBase}/api/sessions/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ subject: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start class');
      setQrToken(data.token);
      setActiveSubject(data.subject);
      setSecondsLeft(30);
      setRosterTab('present');
      await fetchStats();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsStarting(false);
    }
  };

  const handleEndClass = async () => {
    try {
      await fetch(`${apiBase}/api/sessions/end`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setQrToken('');
      setActiveSubject('');
      setClassNameInput('');
      await fetchStats();
    } catch (err) {
      setError(err.message);
    }
  };

  const progressPct =
    stats.totalStudents > 0 ? Math.round((stats.presentCount / stats.totalStudents) * 100) : 0;

  return (
    <div style={{ maxWidth: 520, margin: '0 auto', padding: '1rem' }}>
      {error && (
        <div
          style={{
            background: '#fee2e2',
            color: '#991b1b',
            padding: '10px 14px',
            borderRadius: 10,
            marginBottom: 16,
            fontSize: '0.9rem',
            textAlign: 'center',
          }}
        >
          {error}
        </div>
      )}

      {/* Top Interactive Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 10,
          marginBottom: 18,
        }}
      >
        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: 12,
            padding: '14px 10px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.78rem', color: '#1d4ed8', fontWeight: 600 }}>
            TOTAL STUDENTS
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#1e3a8a', marginTop: 4 }}>
            {stats.totalStudents}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#3b82f6' }}>Registered</div>
        </div>

        <div
          style={{
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 12,
            padding: '14px 10px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.78rem', color: '#15803d', fontWeight: 600 }}>PRESENT</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#14532d', marginTop: 4 }}>
            {stats.presentCount}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#16a34a' }}>{progressPct}% Marked</div>
        </div>

        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: 12,
            padding: '14px 10px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.78rem', color: '#b45309', fontWeight: 600 }}>LEFT</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#78350f', marginTop: 4 }}>
            {stats.remainingCount}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#d97706' }}>Remaining</div>
        </div>
      </div>

      {/* Either Class Setup Card OR Active QR Display */}
      {!qrToken ? (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e5e7eb',
            borderRadius: 16,
            padding: '1.5rem',
            boxShadow: '0 4px 16px rgba(0,0,0,0.05)',
            textAlign: 'center',
          }}
        >
          <h2 style={{ marginBottom: 6, fontSize: '1.25rem' }}>Start a Class Session</h2>
          <p style={{ color: '#4b5563', fontSize: '0.9rem', marginBottom: 18 }}>
            There are currently <strong>{stats.totalStudents}</strong> registered students in the
            class. Name your class below to generate its live attendance QR code.
          </p>

          <form onSubmit={handleStartClass}>
            <input
              type="text"
              placeholder="Enter class name (e.g., Data Structures, CS-301)"
              value={classNameInput}
              onChange={(e) => setClassNameInput(e.target.value)}
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: 10,
                border: '1px solid #d1d5db',
                fontSize: '0.95rem',
                marginBottom: 12,
                boxSizing: 'border-box',
              }}
            />
            <button
              type="submit"
              disabled={isStarting}
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: 10,
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '1rem',
                cursor: 'pointer',
              }}
            >
              {isStarting ? 'Creating Session...' : 'Generate Class QR Code'}
            </button>
          </form>
        </div>
      ) : (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e5e7eb',
            borderRadius: 16,
            padding: '1.25rem',
            boxShadow: '0 4px 20px rgba(0,0,0,0.06)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
              paddingBottom: 10,
              borderBottom: '1px solid #f3f4f6',
            }}
          >
            <div style={{ textAlign: 'left' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: '#2563eb',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Active Class
              </span>
              <h2 style={{ margin: 0, fontSize: '1.2rem', color: '#111827' }}>{activeSubject}</h2>
            </div>

            <button
              type="button"
              onClick={handleEndClass}
              style={{
                padding: '7px 12px',
                borderRadius: 8,
                border: '1px solid #fca5a5',
                background: '#fef2f2',
                color: '#b91c1c',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              End Class
            </button>
          </div>

          <p style={{ color: '#4b5563', fontSize: '0.88rem', marginBottom: 14 }}>
            Scan to mark attendance • Refreshes every 30s
          </p>

          <div
            style={{
              display: 'inline-block',
              padding: 18,
              background: '#ffffff',
              borderRadius: 14,
              border: '1px solid #e5e7eb',
            }}
          >
            <QRCodeSVG value={qrToken} size={220} level="M" />
            <div style={{ marginTop: 10, fontSize: '0.85rem', color: '#2563eb', fontWeight: 600 }}>
              Refreshing in {secondsLeft}s
            </div>
          </div>

          {/* Live Progress Bar */}
          <div style={{ marginTop: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.8rem',
                color: '#4b5563',
                marginBottom: 4,
              }}
            >
              <span>Attendance Progress</span>
              <span>
                {stats.presentCount} / {stats.totalStudents} students ({progressPct}%)
              </span>
            </div>
            <div
              style={{
                height: 8,
                background: '#e5e7eb',
                borderRadius: 999,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progressPct}%`,
                  height: '100%',
                  background: '#16a34a',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>

          {/* Interactive Present vs. Left Student Roster Tabs */}
          <div style={{ marginTop: 20, textAlign: 'left' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <button
                type="button"
                onClick={() => setRosterTab('present')}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: rosterTab === 'present' ? '1px solid #16a34a' : '1px solid #e5e7eb',
                  background: rosterTab === 'present' ? '#dcfce7' : '#f9fafb',
                  color: rosterTab === 'present' ? '#166534' : '#4b5563',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Present ({stats.presentCount})
              </button>
              <button
                type="button"
                onClick={() => setRosterTab('remaining')}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: rosterTab === 'remaining' ? '1px solid #d97706' : '1px solid #e5e7eb',
                  background: rosterTab === 'remaining' ? '#fef3c7' : '#f9fafb',
                  color: rosterTab === 'remaining' ? '#92400e' : '#4b5563',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Left ({stats.remainingCount})
              </button>
            </div>

            {rosterTab === 'present' ? (
              stats.presentStudents.length === 0 ? (
                <p style={{ color: '#6b7280', fontSize: '0.88rem', textAlign: 'center', padding: 12 }}>
                  No students have scanned yet.
                </p>
              ) : (
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: 220, overflowY: 'auto' }}>
                  {stats.presentStudents.map((s) => (
                    <li
                      key={s.user_id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '9px 12px',
                        background: '#f0fdf4',
                        border: '1px solid #bbf7d0',
                        borderRadius: 8,
                        marginBottom: 6,
                        fontSize: '0.88rem',
                      }}
                    >
                      <span>
                        <strong>{s.full_name}</strong>
                        {s.roll_number ? ` (${s.roll_number})` : ''}
                      </span>
                      <span style={{ color: '#16a34a', fontWeight: 600 }}>
                        {new Date(s.scanned_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )
            ) : stats.remainingStudents.length === 0 ? (
              <p style={{ color: '#16a34a', fontSize: '0.88rem', textAlign: 'center', padding: 12 }}>
                All registered students are present!
              </p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: 220, overflowY: 'auto' }}>
                {stats.remainingStudents.map((s) => (
                  <li
                    key={s.user_id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '9px 12px',
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      borderRadius: 8,
                      marginBottom: 6,
                      fontSize: '0.88rem',
                    }}
                  >
                    <span>
                      <strong>{s.full_name}</strong>
                      {s.roll_number ? ` (${s.roll_number})` : ''}
                    </span>
                    <span style={{ color: '#d97706', fontWeight: 500 }}>Pending</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}