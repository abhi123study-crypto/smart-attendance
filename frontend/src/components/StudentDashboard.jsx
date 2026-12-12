import { useEffect, useState, useCallback } from 'react';
import MobileQRScanner from './MobileQRScanner';

const SUBJECT_COLORS = ['#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

function CircularRing({ percentage = 0, size = 72, stroke = 7, color = '#10b981', track = 'rgba(255,255,255,0.2)', textColor = '#ffffff' }) {
  const safePct = Math.min(100, Math.max(0, Number(percentage) || 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safePct / 100) * circumference;

  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span style={{ position: 'absolute', fontSize: size * 0.22, fontWeight: 800, color: textColor }}>
        {Math.round(safePct)}%
      </span>
    </div>
  );
}

export default function StudentDashboard({ user, token, apiBase, onLogout }) {
  const baseUrl = (apiBase || import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'scanner' | 'services' | 'profile'
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${baseUrl}/api/student/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load attendance data');
      setData(json);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, baseUrl]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const subjects = Array.isArray(data?.subjects) ? data.subjects : [];
  const recentHistory = Array.isArray(data?.recentHistory) ? data.recentHistory : [];
  const overallPct = Number(data?.overallPercentage ?? 0);
  const attended = data?.attendedClasses ?? 0;
  const total = data?.totalClasses ?? 0;
  const remaining = data?.remainingClasses ?? Math.max(total - attended, 0);
  const firstName = (user?.full_name || 'Student').split(' ')[0];
  const isOnTrack = overallPct >= 75;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f3f6fc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        paddingBottom: 92,
      }}
    >
      <div style={{ maxWidth: 440, margin: '0 auto', padding: '18px 16px' }}>
        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#991b1b',
              padding: '10px 14px',
              borderRadius: 12,
              fontSize: '0.86rem',
              marginBottom: 14,
              textAlign: 'center',
            }}
          >
            {error}
          </div>
        )}

        {/* ==================== SUBJECT DETAIL VIEW ==================== */}
        {selectedSubject ? (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
              <button
                type="button"
                onClick={() => setSelectedSubject(null)}
                style={{
                  border: 'none',
                  background: '#ffffff',
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  fontSize: '1.1rem',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                }}
              >
                ←
              </button>
              <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>
                {selectedSubject.subject_name}
              </h2>
            </div>

            <div
              style={{
                background: '#ffffff',
                borderRadius: 20,
                padding: '20px',
                display: 'flex',
                alignItems: 'center',
                gap: 20,
                boxShadow: '0 4px 18px rgba(15, 23, 42, 0.05)',
                marginBottom: 16,
              }}
            >
              <CircularRing
                percentage={selectedSubject.percentage}
                size={84}
                stroke={8}
                color={selectedSubject.percentage >= 75 ? '#10b981' : '#ef4444'}
                track="#e2e8f0"
                textColor="#0f172a"
              />
              <div>
                <div style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 600 }}>Attendance</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: '4px 0' }}>
                  {selectedSubject.attended_classes} / {selectedSubject.total_classes} Classes
                </div>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '3px 10px',
                    borderRadius: 999,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    background: selectedSubject.percentage >= 75 ? '#dcfce7' : '#fee2e2',
                    color: selectedSubject.percentage >= 75 ? '#15803d' : '#b91c1c',
                  }}
                >
                  {selectedSubject.percentage >= 85
                    ? 'Excellent'
                    : selectedSubject.percentage >= 75
                    ? 'On Track'
                    : 'Low Attendance'}
                </span>
              </div>
            </div>

            <div
              style={{
                background: '#eef2ff',
                borderRadius: 16,
                padding: '16px',
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#3730a3', marginBottom: 4 }}>
                💡 Insight
              </div>
              <div style={{ fontSize: '0.86rem', color: '#312e81' }}>
                {selectedSubject.percentage >= 75
                  ? 'Your attendance is in great shape. Keep it up!'
                  : 'Attend upcoming sessions to stay above the 75% requirement.'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedSubject(null);
                setActiveTab('scanner');
              }}
              style={{
                width: '100%',
                padding: '13px',
                borderRadius: 12,
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.95rem',
                cursor: 'pointer',
              }}
            >
              Scan QR for {selectedSubject.subject_name} →
            </button>
          </div>
        ) : activeTab === 'home' ? (
          /* ==================== HOME DASHBOARD ==================== */
          <div>
            {/* Greeting Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#0f172a' }}>
                  Hello, {firstName} 👋
                </h1>
                <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  {isOnTrack ? "Keep going! You're doing great." : 'Stay consistent to boost your score.'}
                </p>
              </div>
              <button
                type="button"
                onClick={loadDashboard}
                title="Refresh"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  border: 'none',
                  background: '#ffffff',
                  boxShadow: '0 2px 10px rgba(0,0,0,0.06)',
                  cursor: 'pointer',
                  fontSize: '1rem',
                }}
              >
                🔔
              </button>
            </div>

            {/* Dark Blue Hero Attendance Card */}
            <div
              style={{
                background: 'linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 100%)',
                borderRadius: 22,
                padding: '20px',
                color: '#ffffff',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                boxShadow: '0 10px 24px rgba(30, 58, 138, 0.28)',
                marginBottom: 14,
              }}
            >
              <div>
                <div style={{ fontSize: '0.82rem', opacity: 0.85, fontWeight: 600 }}>
                  Attendance Percentage
                </div>
                <div style={{ fontSize: '2.1rem', fontWeight: 800, margin: '4px 0 8px' }}>
                  {loading ? '...' : `${overallPct}%`}
                </div>
                <span
                  style={{
                    display: 'inline-block',
                    background: isOnTrack ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.25)',
                    color: isOnTrack ? '#6ee7b7' : '#fca5a5',
                    padding: '4px 10px',
                    borderRadius: 999,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  ● {isOnTrack ? 'On Track' : 'Needs Focus'}
                </span>
              </div>
              <CircularRing percentage={overallPct} size={78} stroke={7} color="#34d399" />
            </div>

            {/* Classes Attended & Remaining Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: 16,
                  padding: '14px',
                  boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
                  📅 Classes Attended
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                  {attended} <span style={{ fontSize: '0.85rem', color: '#94a3b8' }}>/ {total}</span>
                </div>
              </div>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: 16,
                  padding: '14px',
                  boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
                  ⏳ Missed / Left
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                  {remaining} <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>Classes</span>
                </div>
              </div>
            </div>

            {/* Subject Overview */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                Subject Overview
              </h3>
              <span style={{ fontSize: '0.8rem', color: '#2563eb', fontWeight: 700 }}>
                {subjects.length} Subjects
              </span>
            </div>

            {loading ? (
              <p style={{ textAlign: 'center', color: '#64748b', padding: '1rem' }}>Loading subjects...</p>
            ) : subjects.length === 0 ? (
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: 16,
                  padding: '20px',
                  textAlign: 'center',
                  color: '#64748b',
                  fontSize: '0.88rem',
                }}
              >
                No classes recorded yet. Tap the blue <strong>QR</strong> button below to scan!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {subjects.map((sub, idx) => {
                  const color = SUBJECT_COLORS[idx % SUBJECT_COLORS.length];
                  return (
                    <div
                      key={idx}
                      onClick={() => setSelectedSubject(sub)}
                      style={{
                        background: '#ffffff',
                        borderRadius: 16,
                        padding: '14px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        cursor: 'pointer',
                        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                      }}
                    >
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 12,
                          background: `${color}18`,
                          color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '1rem',
                          flexShrink: 0,
                        }}
                      >
                        {(sub.subject_name || 'S')[0].toUpperCase()}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: '0.92rem', color: '#0f172a' }}>
                            {sub.subject_name}
                          </span>
                          <span style={{ fontWeight: 700, fontSize: '0.85rem', color }}>
                            {sub.percentage}%
                          </span>
                        </div>
                        <div style={{ height: 6, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${sub.percentage}%`,
                              height: '100%',
                              background: color,
                              borderRadius: 999,
                            }}
                          />
                        </div>
                      </div>
                      <span style={{ color: '#94a3b8', fontWeight: 700 }}>›</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'scanner' ? (
          /* ==================== QR SCANNER TAB ==================== */
          <div
            style={{
              background: '#ffffff',
              borderRadius: 20,
              padding: '16px',
              boxShadow: '0 4px 18px rgba(15, 23, 42, 0.06)',
            }}
          >
            <MobileQRScanner
              token={token}
              apiBase={baseUrl}
              onSuccess={() => {
                loadDashboard();
                setTimeout(() => setActiveTab('home'), 1500);
              }}
            />
          </div>
        ) : activeTab === 'services' ? (
          /* ==================== SERVICES & HISTORY TAB ==================== */
          <div>
            <h2 style={{ margin: '0 0 14px', fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
              Services & Activity
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              {[
                { icon: '📊', title: 'Attendance Analytics', sub: `Overall score: ${overallPct}% across ${subjects.length} subjects` },
                { icon: '🔔', title: 'Low Attendance Alerts', sub: isOnTrack ? 'All clear — above 75% threshold' : 'Warning — below 75% target' },
                { icon: '🕒', title: 'Recent Check-ins', sub: `${recentHistory.length} recent scans recorded` },
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    background: '#ffffff',
                    borderRadius: 16,
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                  }}
                >
                  <span style={{ fontSize: '1.35rem' }}>{item.icon}</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#0f172a' }}>{item.title}</div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{item.sub}</div>
                  </div>
                </div>
              ))}
            </div>

            <div
              style={{
                background: '#eef2ff',
                borderRadius: 18,
                padding: '18px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '1.5rem', marginBottom: 4 }}>🏆</div>
              <div style={{ fontWeight: 800, color: '#1e3a8a', fontSize: '0.95rem' }}>
                Stay Consistent!
              </div>
              <div style={{ fontSize: '0.82rem', color: '#4338ca', marginTop: 4 }}>
                Your regular attendance today builds a better tomorrow.
              </div>
            </div>
          </div>
        ) : (
          /* ==================== PROFILE TAB ==================== */
          <div
            style={{
              background: '#ffffff',
              borderRadius: 20,
              padding: '24px 18px',
              textAlign: 'center',
              boxShadow: '0 4px 18px rgba(15, 23, 42, 0.05)',
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: '#dbeafe',
                color: '#1d4ed8',
                fontSize: '1.6rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 10,
              }}
            >
              {firstName[0]?.toUpperCase()}
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: '1.15rem', color: '#0f172a' }}>
              {user?.full_name || 'Student'}
            </h2>
            <p style={{ margin: '0 0 4px', fontSize: '0.86rem', color: '#64748b' }}>{user?.email}</p>
            {user?.roll_number && (
              <p style={{ margin: '0 0 18px', fontSize: '0.86rem', fontWeight: 700, color: '#2563eb' }}>
                Roll No: {user.roll_number}
              </p>
            )}
            <button
              type="button"
              onClick={onLogout}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: 12,
                border: 'none',
                background: '#ef4444',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.95rem',
                cursor: 'pointer',
              }}
            >
              Logout
            </button>
          </div>
        )}
      </div>

      {/* ==================== BOTTOM NAVIGATION BAR ==================== */}
      <nav
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          background: '#ffffff',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-around',
          alignItems: 'center',
          height: 68,
          maxWidth: 440,
          margin: '0 auto',
          boxShadow: '0 -4px 16px rgba(15, 23, 42, 0.05)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            setSelectedSubject(null);
            setActiveTab('home');
          }}
          style={navBtnStyle(activeTab === 'home')}
        >
          <span>🏠</span>
          <span style={{ fontSize: '0.7rem' }}>Home</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedSubject(null);
            setActiveTab('scanner');
          }}
          style={{
            width: 54,
            height: 54,
            borderRadius: '50%',
            border: '4px solid #f3f6fc',
            background: '#2563eb',
            color: '#ffffff',
            fontSize: '1.25rem',
            cursor: 'pointer',
            marginTop: -24,
            boxShadow: '0 6px 16px rgba(37, 99, 235, 0.35)',
          }}
          title="Scan QR Code"
        >
          📷
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedSubject(null);
            setActiveTab('services');
          }}
          style={navBtnStyle(activeTab === 'services')}
        >
          <span>⚡</span>
          <span style={{ fontSize: '0.7rem' }}>Services</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedSubject(null);
            setActiveTab('profile');
          }}
          style={navBtnStyle(activeTab === 'profile')}
        >
          <span>👤</span>
          <span style={{ fontSize: '0.7rem' }}>Profile</span>
        </button>
      </nav>
    </div>
  );
}

const navBtnStyle = (active) => ({
  background: 'none',
  border: 'none',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 2,
  color: active ? '#2563eb' : '#64748b',
  fontWeight: active ? 700 : 500,
  cursor: 'pointer',
  fontSize: '1.1rem',
});