import { useEffect, useState, useCallback, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import AttendanceReportExport from './AttendanceReportExport';
import VideoConference from './VideoConference';

function getTeacherNameFromToken(token) {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    return payload.name || 'Teacher';
  } catch {
    return 'Teacher';
  }
}

export default function AdminQRDisplay({ token, apiBase, user }) {
  const baseUrl = (apiBase || import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const teacherUser = {
    ...user,
    role: 'teacher',
    full_name: user?.full_name || getTeacherNameFromToken(token),
  };

  // 'roster' | 'session' | 'history' | 'report' | 'video'
  const [page, setPage] = useState('roster');
  const [classNameInput, setClassNameInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubject, setActiveSubject] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [expiresAt, setExpiresAt] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [isStarting, setIsStarting] = useState(false);

  const [isDesktop, setIsDesktop] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 860 : false
  );

  const [stats, setStats] = useState({
    totalStudents: 0,
    presentCount: 0,
    remainingCount: 0,
    presentStudents: [],
    remainingStudents: [],
  });
  const [rosterTab, setRosterTab] = useState('present');

  // State for All Class Records (History list + Selected class detail)
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [historyTab, setHistoryTab] = useState('present');

  const [error, setError] = useState('');
  const isFetchingQr = useRef(false);

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 860);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${baseUrl}/api/session-logs`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) {
          setError(errData.error || 'Session expired. Please log out and log in again.');
        }
        return;
      }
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
      // Keep polling silently on transient network hiccups
    }
  }, [token, baseUrl]);

  const fetchHistoryList = useCallback(async () => {
    setLoadingHistory(true);
    setError('');
    try {
      const res = await fetch(`${baseUrl}/api/sessions/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load class history');
      setHistoryList(Array.isArray(data.sessions) ? data.sessions : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingHistory(false);
    }
  }, [token, baseUrl]);

  const fetchSessionRecord = async (sessionId) => {
    setLoadingRecord(true);
    setError('');
    try {
      const res = await fetch(`${baseUrl}/api/sessions/${sessionId}/records`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load class attendance record');
      setSelectedRecord(data);
      setHistoryTab('present');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingRecord(false);
    }
  };

  const openHistoryPage = () => {
    setPage('history');
    setSelectedRecord(null);
    fetchHistoryList();
  };

  const refreshQrToken = useCallback(async () => {
    if (isFetchingQr.current) return;
    isFetchingQr.current = true;
    try {
      const res = await fetch(`${baseUrl}/api/qr-token`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch QR code');

      if (data.active && data.token) {
        setQrToken(data.token);
        setActiveSubject(data.subject || '');
        setExpiresAt(Date.now() + 30000);
        setSecondsLeft(30);
      } else {
        setQrToken('');
        setExpiresAt(null);
        setActiveSubject('');
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      isFetchingQr.current = false;
    }
  }, [token, baseUrl]);

  useEffect(() => {
    fetchStats();
    refreshQrToken();

    const statsInterval = setInterval(fetchStats, 4000);
    return () => clearInterval(statsInterval);
  }, [fetchStats, refreshQrToken]);

  useEffect(() => {
    if (!qrToken || !expiresAt || page !== 'session') return;

    const tick = setInterval(() => {
      const remaining = Math.ceil((expiresAt - Date.now()) / 1000);
      if (remaining <= 0) {
        setSecondsLeft(0);
        refreshQrToken();
      } else {
        setSecondsLeft(remaining);
      }
    }, 500);

    return () => clearInterval(tick);
  }, [qrToken, expiresAt, page, refreshQrToken]);

  const allRegisteredStudents = [
    ...stats.presentStudents.map((s) => ({ ...s, isPresent: true })),
    ...stats.remainingStudents.map((s) => ({ ...s, isPresent: false })),
  ].sort((a, b) => {
    const rollA = (a.roll_number || '').toLowerCase();
    const rollB = (b.roll_number || '').toLowerCase();
    if (rollA && rollB) return rollA.localeCompare(rollB, undefined, { numeric: true });
    if (rollA) return -1;
    if (rollB) return 1;
    return (a.full_name || '').localeCompare(b.full_name || '');
  });

  const filteredStudents = allRegisteredStudents.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (s.full_name || '').toLowerCase().includes(q) ||
      (s.roll_number || '').toLowerCase().includes(q)
    );
  });

  const handleGenerateQrPage = async (e) => {
    e.preventDefault();
    const subjectName = classNameInput.trim() || activeSubject || 'General Lecture';
    setIsStarting(true);
    setError('');
    try {
      const res = await fetch(`${baseUrl}/api/sessions/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ subject: subjectName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start class session');

      setQrToken(data.token);
      setActiveSubject(data.subject);
      setExpiresAt(Date.now() + 30000);
      setSecondsLeft(30);
      setRosterTab('present');
      await fetchStats();
      setPage('session');
    } catch (err) {
      setError(err.message);
    } finally {
      setIsStarting(false);
    }
  };

  const handleEndClass = async () => {
    try {
      await fetch(`${baseUrl}/api/sessions/end`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setQrToken('');
      setExpiresAt(null);
      setActiveSubject('');
      setClassNameInput('');
      await fetchStats();
      setPage('roster');
    } catch (err) {
      setError(err.message);
    }
  };

  const progressPct =
    stats.totalStudents > 0 ? Math.round((stats.presentCount / stats.totalStudents) * 100) : 0;

  const selectedRecordPct =
    selectedRecord?.totalStudents > 0
      ? Math.round((selectedRecord.presentCount / selectedRecord.totalStudents) * 100)
      : 0;

  return (
    <div
      style={{
        maxWidth: isDesktop ? 1120 : 560,
        margin: '0 auto',
        padding: isDesktop ? '1.5rem' : '1rem',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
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

      {/* =====================================================================
          PAGE 1: CLASS STUDENTS DIRECTORY & GENERATE QR LAUNCHER
         ===================================================================== */}
      {page === 'roster' && (
        <div>
          <div
            style={{
              background: 'linear-gradient(135deg, #1d4ed8, #2563eb)',
              color: '#ffffff',
              borderRadius: 18,
              padding: isDesktop ? '1.5rem 1.75rem' : '1.25rem',
              marginBottom: 20,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 14,
              boxShadow: '0 6px 18px rgba(37, 99, 235, 0.22)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.8rem', opacity: 0.9, fontWeight: 600 }}>
                REGISTERED CLASS STRENGTH
              </div>
              <div style={{ fontSize: isDesktop ? '2.25rem' : '2rem', fontWeight: 800, lineHeight: 1.1, marginTop: 4 }}>
                {stats.totalStudents}{' '}
                <span style={{ fontSize: '1rem', fontWeight: 500 }}>Students</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={openHistoryPage}
                style={{
                  background: 'rgba(255, 255, 255, 0.18)',
                  color: '#ffffff',
                  border: '1px solid rgba(255, 255, 255, 0.45)',
                  borderRadius: 10,
                  padding: '10px 16px',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                Class History
              </button>

              <button
                type="button"
                onClick={() => setPage('report')}
                style={{
                  background: '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '10px 16px',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                NC/DC Export
              </button>

              <button
                type="button"
                onClick={() => setPage('video')}
                style={{
                  background: '#7c3aed',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '10px 16px',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                Video Class
              </button>

              {qrToken && (
                <button
                  type="button"
                  onClick={() => setPage('session')}
                  style={{
                    background: '#ffffff',
                    color: '#1d4ed8',
                    border: 'none',
                    borderRadius: 10,
                    padding: '10px 16px',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                  }}
                >
                  Resume Active QR →
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isDesktop ? '380px 1fr' : '1fr',
              gap: 20,
              alignItems: 'start',
            }}
          >
            {/* Left Column: Start QR Attendance + Quick Launchers */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e5e7eb',
                  borderRadius: 16,
                  padding: '1.25rem',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
                }}
              >
                <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem', color: '#111827' }}>
                  Start Attendance Session
                </h3>
                <p style={{ margin: '0 0 12px', fontSize: '0.86rem', color: '#4b5563' }}>
                  Enter the class or subject name and click below to open the live QR scanner page.
                </p>
                <form
                  onSubmit={handleGenerateQrPage}
                  style={{ display: 'flex', flexDirection: isDesktop ? 'column' : 'row', gap: 10, flexWrap: 'wrap' }}
                >
                  <input
                    type="text"
                    placeholder="Class Name (e.g., Data Structures, CS-301)"
                    value={classNameInput}
                    onChange={(e) => setClassNameInput(e.target.value)}
                    required
                    style={{
                      flex: '1 1 220px',
                      padding: '11px 14px',
                      borderRadius: 10,
                      border: '1px solid #d1d5db',
                      fontSize: '0.92rem',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isStarting}
                    style={{
                      flex: isDesktop ? 'none' : '1 1 160px',
                      padding: '11px 16px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#16a34a',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.92rem',
                      cursor: 'pointer',
                    }}
                  >
                    {isStarting ? 'Opening...' : 'Generate QR Code →'}
                  </button>
                </form>
              </div>

              {isDesktop && (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 16,
                    padding: '1.25rem',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
                  }}
                >
                  <h4 style={{ margin: '0 0 10px', fontSize: '0.96rem', color: '#111827' }}>
                    Quick Classroom Tools
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setPage('video')}
                      style={{
                        textAlign: 'left',
                        padding: '11px 14px',
                        borderRadius: 10,
                        border: '1px solid #ddd6fe',
                        background: '#f5f3ff',
                        color: '#5b21b6',
                        fontWeight: 700,
                        fontSize: '0.88rem',
                        cursor: 'pointer',
                      }}
                    >
                      📹 Start Live Video Class (Generate Unique Key) →
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage('report')}
                      style={{
                        textAlign: 'left',
                        padding: '11px 14px',
                        borderRadius: 10,
                        border: '1px solid #bbf7d0',
                        background: '#f0fdf4',
                        color: '#166534',
                        fontWeight: 700,
                        fontSize: '0.88rem',
                        cursor: 'pointer',
                      }}
                    >
                      📊 Download NC/DC & Attendance Excel/CSV →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Registered Students Directory */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e5e7eb',
                borderRadius: 16,
                padding: '1.25rem',
                boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  marginBottom: 12,
                  flexWrap: 'wrap',
                }}
              >
                <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#111827' }}>
                  Total Class Students ({stats.totalStudents})
                </h3>
                <input
                  type="text"
                  placeholder="Search name or roll no..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid #d1d5db',
                    fontSize: '0.85rem',
                    width: isDesktop ? 230 : 190,
                  }}
                />
              </div>

              {filteredStudents.length === 0 ? (
                <p style={{ color: '#6b7280', fontSize: '0.9rem', textAlign: 'center', padding: '1rem 0' }}>
                  {stats.totalStudents === 0
                    ? 'No students registered yet.'
                    : 'No matching student found.'}
                </p>
              ) : (
                <div style={{ overflowX: 'auto', maxHeight: isDesktop ? 520 : 'none', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ textAlign: 'left', padding: '10px 12px', color: '#4b5563' }}>#</th>
                        <th style={{ textAlign: 'left', padding: '10px 12px', color: '#4b5563' }}>Roll No</th>
                        <th style={{ textAlign: 'left', padding: '10px 12px', color: '#4b5563' }}>Student Name</th>
                        {isDesktop && (
                          <th style={{ textAlign: 'left', padding: '10px 12px', color: '#4b5563' }}>Email</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStudents.map((student, idx) => (
                        <tr key={student.user_id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '10px 12px', color: '#6b7280' }}>{idx + 1}</td>
                          <td style={{ padding: '10px 12px', fontWeight: 600, color: '#1d4ed8' }}>
                            {student.roll_number || '—'}
                          </td>
                          <td style={{ padding: '10px 12px', fontWeight: 500, color: '#111827' }}>
                            {student.full_name}
                          </td>
                          {isDesktop && (
                            <td style={{ padding: '10px 12px', color: '#6b7280', fontSize: '0.84rem' }}>
                              {student.email || '—'}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PAGE 2: QR CODE GENERATOR + LIVE PRESENT & ABSENT STUDENTS
         ===================================================================== */}
      {page === 'session' && (
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 14,
            }}
          >
            <button
              type="button"
              onClick={() => setPage('roster')}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid #d1d5db',
                background: '#ffffff',
                color: '#374151',
                fontWeight: 600,
                fontSize: '0.86rem',
                cursor: 'pointer',
              }}
            >
              ← Student List
            </button>

            <button
              type="button"
              onClick={handleEndClass}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid #fca5a5',
                background: '#fef2f2',
                color: '#b91c1c',
                fontWeight: 600,
                fontSize: '0.86rem',
                cursor: 'pointer',
              }}
            >
              End Class
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 12,
              marginBottom: 18,
            }}
          >
            <div
              style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 12,
                padding: '14px 8px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: '#1d4ed8', fontWeight: 700 }}>TOTAL</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#1e3a8a' }}>
                {stats.totalStudents}
              </div>
            </div>

            <div
              style={{
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: 12,
                padding: '14px 8px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: '#15803d', fontWeight: 700 }}>PRESENT</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#14532d' }}>
                {stats.presentCount}
              </div>
            </div>

            <div
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 12,
                padding: '14px 8px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: '#b91c1c', fontWeight: 700 }}>ABSENT</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#7f1d1d' }}>
                {stats.remainingCount}
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isDesktop ? '1fr 1fr' : '1fr',
              gap: 20,
              alignItems: 'start',
            }}
          >
            {/* Left: Rotating QR Code */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e5e7eb',
                borderRadius: 16,
                padding: '1.5rem',
                boxShadow: '0 4px 20px rgba(0,0,0,0.06)',
                textAlign: 'center',
              }}
            >
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: '#2563eb',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                Active Class
              </span>
              <h2 style={{ margin: '4px 0 6px', fontSize: '1.35rem', color: '#111827' }}>
                {activeSubject || 'Class Session'}
              </h2>
              <p style={{ color: '#4b5563', fontSize: '0.86rem', marginBottom: 16 }}>
                Scan to mark attendance • Refreshes every 30s
              </p>

              {qrToken ? (
                <div
                  style={{
                    display: 'inline-block',
                    padding: 20,
                    background: '#ffffff',
                    borderRadius: 14,
                    border: '1px solid #e5e7eb',
                  }}
                >
                  <QRCodeSVG value={qrToken} size={isDesktop ? 260 : 220} level="M" />
                  <div style={{ marginTop: 12, fontSize: '0.88rem', color: '#2563eb', fontWeight: 700 }}>
                    {secondsLeft > 0 ? `Refreshing in ${secondsLeft}s` : 'Refreshing code...'}
                  </div>
                </div>
              ) : (
                <p style={{ color: '#6b7280', padding: '2rem 0' }}>Generating QR code...</p>
              )}

              <div style={{ marginTop: 18 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.82rem',
                    color: '#4b5563',
                    marginBottom: 4,
                  }}
                >
                  <span>Class Attendance</span>
                  <span>
                    {stats.presentCount} / {stats.totalStudents} ({progressPct}%)
                  </span>
                </div>
                <div style={{ height: 8, background: '#e5e7eb', borderRadius: 999, overflow: 'hidden' }}>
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
            </div>

            {/* Right: Live Present / Absent Student Feed */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e5e7eb',
                borderRadius: 16,
                padding: '1.25rem',
                boxShadow: '0 4px 20px rgba(0,0,0,0.06)',
              }}
            >
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button
                  type="button"
                  onClick={() => setRosterTab('present')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 8,
                    border: rosterTab === 'present' ? '1px solid #16a34a' : '1px solid #e5e7eb',
                    background: rosterTab === 'present' ? '#dcfce7' : '#f9fafb',
                    color: rosterTab === 'present' ? '#166534' : '#4b5563',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                  }}
                >
                  Present Students ({stats.presentCount})
                </button>
                <button
                  type="button"
                  onClick={() => setRosterTab('absent')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: 8,
                    border: rosterTab === 'absent' ? '1px solid #dc2626' : '1px solid #e5e7eb',
                    background: rosterTab === 'absent' ? '#fee2e2' : '#f9fafb',
                    color: rosterTab === 'absent' ? '#991b1b' : '#4b5563',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                  }}
                >
                  Absent Students ({stats.remainingCount})
                </button>
              </div>

              {rosterTab === 'present' ? (
                stats.presentStudents.length === 0 ? (
                  <p style={{ color: '#6b7280', fontSize: '0.88rem', textAlign: 'center', padding: 16 }}>
                    No students have scanned yet.
                  </p>
                ) : (
                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: 0,
                      maxHeight: isDesktop ? 420 : 260,
                      overflowY: 'auto',
                    }}
                  >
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
                          {s.roll_number ? ` • Roll: ${s.roll_number}` : ''}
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
                <p style={{ color: '#16a34a', fontSize: '0.88rem', textAlign: 'center', padding: 16 }}>
                  All registered students are present!
                </p>
              ) : (
                <ul
                  style={{
                    listStyle: 'none',
                    padding: 0,
                    margin: 0,
                    maxHeight: isDesktop ? 420 : 260,
                    overflowY: 'auto',
                  }}
                >
                  {stats.remainingStudents.map((s) => (
                    <li
                      key={s.user_id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '9px 12px',
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        borderRadius: 8,
                        marginBottom: 6,
                        fontSize: '0.88rem',
                      }}
                    >
                      <span>
                        <strong>{s.full_name}</strong>
                        {s.roll_number ? ` • Roll: ${s.roll_number}` : ''}
                      </span>
                      <span style={{ color: '#dc2626', fontWeight: 600 }}>Absent</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PAGE 3: ALL CLASS ATTENDANCE RECORDS (LIST + DRILL-DOWN)
         ===================================================================== */}
      {page === 'history' && (
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 14,
            }}
          >
            <button
              type="button"
              onClick={() => (selectedRecord ? setSelectedRecord(null) : setPage('roster'))}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid #d1d5db',
                background: '#ffffff',
                color: '#374151',
                fontWeight: 600,
                fontSize: '0.86rem',
                cursor: 'pointer',
              }}
            >
              {selectedRecord ? '← All Classes' : '← Back to Student List'}
            </button>

            <button
              type="button"
              onClick={() =>
                selectedRecord
                  ? fetchSessionRecord(selectedRecord.session.sessionId)
                  : fetchHistoryList()
              }
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid #bfdbfe',
                background: '#eff6ff',
                color: '#1d4ed8',
                fontWeight: 600,
                fontSize: '0.86rem',
                cursor: 'pointer',
              }}
            >
              Refresh
            </button>
          </div>

          {!selectedRecord && (
            <div>
              <h2 style={{ margin: '0 0 14px', fontSize: '1.25rem', color: '#111827' }}>
                All Class Records ({historyList.length})
              </h2>

              {loadingHistory || loadingRecord ? (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 16,
                    padding: '2rem',
                    textAlign: 'center',
                    color: '#6b7280',
                  }}
                >
                  Loading class records...
                </div>
              ) : historyList.length === 0 ? (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 16,
                    padding: '2rem',
                    textAlign: 'center',
                    color: '#6b7280',
                  }}
                >
                  No classes have been taken yet. Start a class session to record attendance.
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isDesktop ? 'repeat(auto-fill, minmax(320px, 1fr))' : '1fr',
                    gap: 12,
                  }}
                >
                  {historyList.map((cls) => {
                    const pct =
                      cls.totalStudents > 0
                        ? Math.round((cls.presentCount / cls.totalStudents) * 100)
                        : 0;
                    return (
                      <div
                        key={cls.sessionId}
                        onClick={() => fetchSessionRecord(cls.sessionId)}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #e5e7eb',
                          borderRadius: 14,
                          padding: '14px 16px',
                          cursor: 'pointer',
                          boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 4,
                          }}
                        >
                          <strong style={{ fontSize: '1rem', color: '#111827' }}>
                            {cls.subject}
                          </strong>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: 999,
                              background: cls.isActive ? '#dcfce7' : '#f3f4f6',
                              color: cls.isActive ? '#15803d' : '#4b5563',
                            }}
                          >
                            {cls.isActive ? 'Active' : 'Completed'}
                          </span>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: '0.82rem',
                            color: '#6b7280',
                            marginBottom: 8,
                          }}
                        >
                          <span>
                            {new Date(cls.createdAt).toLocaleString([], {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                          <span style={{ fontWeight: 700, color: '#16a34a' }}>
                            {cls.presentCount} / {cls.totalStudents} Present ({pct}%) ›
                          </span>
                        </div>

                        <div style={{ height: 6, background: '#e5e7eb', borderRadius: 999, overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${pct}%`,
                              height: '100%',
                              background: pct >= 75 ? '#16a34a' : '#f59e0b',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {selectedRecord && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop ? '380px 1fr' : '1fr',
                gap: 18,
                alignItems: 'start',
              }}
            >
              <div>
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e5e7eb',
                    borderRadius: 16,
                    padding: '1.25rem',
                    marginBottom: 14,
                    boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: '#2563eb',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}
                    >
                      Class Attendance Record
                    </span>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: selectedRecord.session.isActive ? '#dcfce7' : '#f3f4f6',
                        color: selectedRecord.session.isActive ? '#15803d' : '#4b5563',
                      }}
                    >
                      {selectedRecord.session.isActive ? 'In Progress' : 'Completed'}
                    </span>
                  </div>

                  <h2 style={{ margin: '6px 0 4px', fontSize: '1.25rem', color: '#111827' }}>
                    {selectedRecord.session.subject}
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: '#6b7280' }}>
                    {new Date(selectedRecord.session.createdAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>

                  <div style={{ marginTop: 14 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.82rem',
                        color: '#4b5563',
                        marginBottom: 4,
                      }}
                    >
                      <span>Attendance Rate</span>
                      <strong>{selectedRecordPct}%</strong>
                    </div>
                    <div style={{ height: 8, background: '#e5e7eb', borderRadius: 999, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${selectedRecordPct}%`,
                          height: '100%',
                          background: '#16a34a',
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: 12,
                      padding: '12px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', color: '#1d4ed8', fontWeight: 700 }}>TOTAL</div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#1e3a8a' }}>
                      {selectedRecord.totalStudents}
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      borderRadius: 12,
                      padding: '12px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', color: '#15803d', fontWeight: 700 }}>PRESENT</div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#14532d' }}>
                      {selectedRecord.presentCount}
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: 12,
                      padding: '12px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', color: '#b91c1c', fontWeight: 700 }}>ABSENT</div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#7f1d1d' }}>
                      {selectedRecord.absentCount}
                    </div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e5e7eb',
                  borderRadius: 16,
                  padding: '1.25rem',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.04)',
                }}
              >
                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  <button
                    type="button"
                    onClick={() => setHistoryTab('present')}
                    style={{
                      flex: 1,
                      padding: '9px 10px',
                      borderRadius: 8,
                      border: historyTab === 'present' ? '1px solid #16a34a' : '1px solid #e5e7eb',
                      background: historyTab === 'present' ? '#dcfce7' : '#f9fafb',
                      color: historyTab === 'present' ? '#166534' : '#4b5563',
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                    }}
                  >
                    Present ({selectedRecord.presentCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryTab('absent')}
                    style={{
                      flex: 1,
                      padding: '9px 10px',
                      borderRadius: 8,
                      border: historyTab === 'absent' ? '1px solid #dc2626' : '1px solid #e5e7eb',
                      background: historyTab === 'absent' ? '#fee2e2' : '#f9fafb',
                      color: historyTab === 'absent' ? '#991b1b' : '#4b5563',
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                    }}
                  >
                    Absent ({selectedRecord.absentCount})
                  </button>
                </div>

                {historyTab === 'present' ? (
                  selectedRecord.presentStudents.length === 0 ? (
                    <p style={{ color: '#6b7280', fontSize: '0.88rem', textAlign: 'center', padding: 12 }}>
                      No students were marked present in this class.
                    </p>
                  ) : (
                    <ul
                      style={{
                        listStyle: 'none',
                        padding: 0,
                        margin: 0,
                        maxHeight: isDesktop ? 420 : 300,
                        overflowY: 'auto',
                      }}
                    >
                      {selectedRecord.presentStudents.map((s) => (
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
                            {s.roll_number ? ` • Roll: ${s.roll_number}` : ''}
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
                ) : selectedRecord.absentStudents.length === 0 ? (
                  <p style={{ color: '#16a34a', fontSize: '0.88rem', textAlign: 'center', padding: 12 }}>
                    100% attendance — no absent students!
                  </p>
                ) : (
                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: 0,
                      maxHeight: isDesktop ? 420 : 300,
                      overflowY: 'auto',
                    }}
                  >
                    {selectedRecord.absentStudents.map((s) => (
                      <li
                        key={s.user_id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '9px 12px',
                          background: '#fef2f2',
                          border: '1px solid #fecaca',
                          borderRadius: 8,
                          marginBottom: 6,
                          fontSize: '0.88rem',
                        }}
                      >
                        <span>
                          <strong>{s.full_name}</strong>
                          {s.roll_number ? ` • Roll: ${s.roll_number}` : ''}
                        </span>
                        <span style={{ color: '#dc2626', fontWeight: 600 }}>Absent</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          PAGE 4: NC / DC & NORMAL PERFORMANCE REPORT (EXCEL / CSV EXPORT)
         ===================================================================== */}
      {page === 'report' && (
        <div>
          <button
            type="button"
            onClick={() => setPage('roster')}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid #d1d5db',
              background: '#ffffff',
              color: '#374151',
              fontWeight: 600,
              fontSize: '0.86rem',
              cursor: 'pointer',
              marginBottom: 12,
            }}
          >
            ← Back to Student List
          </button>
          <AttendanceReportExport apiUrl={baseUrl} token={token} />
        </div>
      )}

      {/* =====================================================================
          PAGE 5: LIVE VIDEO CONFERENCE CLASS (CUSTOM WEBRTC + ADMIN LOBBY)
         ===================================================================== */}
      {page === 'video' && (
        <div>
          <button
            type="button"
            onClick={() => setPage('roster')}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid #d1d5db',
              background: '#ffffff',
              color: '#374151',
              fontWeight: 600,
              fontSize: '0.86rem',
              cursor: 'pointer',
              marginBottom: 12,
            }}
          >
            ← Back to Student List
          </button>
          <VideoConference apiUrl={baseUrl} token={token} user={teacherUser} />
        </div>
      )}
    </div>
  );
}