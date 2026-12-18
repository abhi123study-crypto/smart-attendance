import { useEffect, useState, useCallback } from 'react';
import MobileQRScanner from './MobileQRScanner';
import VideoConference from './VideoConference';

const SUBJECT_COLORS = ['#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

function CircularRing({
  percentage = 0,
  size = 72,
  stroke = 7,
  color = '#10b981',
  track = 'rgba(255,255,255,0.2)',
  textColor = '#ffffff',
}) {
  const safePct = Math.min(100, Math.max(0, Number(percentage) || 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safePct / 100) * circumference;

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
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
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'video' | 'scanner' | 'services' | 'profile'
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 860 : false
  );

  useEffect(() => {
    const handleResize = () => setIsDesktop(window.innerWidth >= 860);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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

  const studentUser = {
    ...user,
    role: 'student',
    full_name: user?.full_name || 'Student',
  };

  const subjects = Array.isArray(data?.subjects) ? data.subjects : [];
  const recentHistory = Array.isArray(data?.recentHistory) ? data.recentHistory : [];
  const overallPct = Number(data?.overallPercentage ?? 0);
  const attended = data?.attendedClasses ?? 0;
  const total = data?.totalClasses ?? 0;
  const remaining = data?.remainingClasses ?? Math.max(total - attended, 0);
  const firstName = (user?.full_name || 'Student').split(' ')[0];
  const isOnTrack = overallPct >= 75;

  const switchTab = (tab) => {
    setSelectedSubject(null);
    setActiveTab(tab);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f3f6fc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        paddingBottom: isDesktop ? 40 : 92,
      }}
    >
      {/* ==================== DESKTOP / LAPTOP TOP NAVBAR ==================== */}
      {isDesktop && (
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
          }}
        >
          <div
            style={{
              maxWidth: 1120,
              margin: '0 auto',
              padding: '12px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb', letterSpacing: '0.06em' }}>
                STUDENT PORTAL
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                {user?.full_name || 'Student'}
                {user?.roll_number ? (
                  <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#64748b', marginLeft: 8 }}>
                    • Roll {user.roll_number}
                  </span>
                ) : null}
              </div>
            </div>

            <nav style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {[
                { id: 'home', label: '🏠 Home' },
                { id: 'video', label: '📹 Join Class' },
                { id: 'scanner', label: '📷 Scan QR' },
                { id: 'services', label: '⚡ Services' },
                { id: 'profile', label: '👤 Profile' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 10,
                    border: activeTab === item.id && !selectedSubject ? '1px solid #bfdbfe' : '1px solid transparent',
                    background:
                      item.id === 'video' && activeTab !== 'video'
                        ? '#f5f3ff'
                        : activeTab === item.id && !selectedSubject
                        ? '#eff6ff'
                        : 'transparent',
                    color:
                      item.id === 'video' && activeTab !== 'video'
                        ? '#332a41'
                        : activeTab === item.id && !selectedSubject
                        ? '#1d4ed8'
                        : '#475569',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                  }}
                >
                  {item.label}
                </button>
              ))}

              <button
                type="button"
                onClick={onLogout}
                style={{
                  marginLeft: 6,
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  color: '#b91c1c',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Logout
              </button>
            </nav>
          </div>
        </header>
      )}

      {/* ==================== MAIN RESPONSIVE CONTAINER ==================== */}
      <div
        style={{
          maxWidth: isDesktop ? 1120 : 480,
          margin: '0 auto',
          padding: isDesktop ? '24px' : '18px 16px',
        }}
      >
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
          <div style={{ maxWidth: 640, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
              <button
                type="button"
                onClick={() => setSelectedSubject(null)}
                style={{
                  border: 'none',
                  background: '#ffffff',
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  fontSize: '1.1rem',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                }}
              >
                ←
              </button>
              <h2 style={{ margin: 0, fontSize: '1.25rem', color: '#0f172a' }}>
                {selectedSubject.subject_name}
              </h2>
            </div>

            <div
              style={{
                background: '#fc6262',
                borderRadius: 20,
                padding: '22px',
                display: 'flex',
                alignItems: 'center',
                gap: 22,
                boxShadow: '0 4px 18px rgba(15, 23, 42, 0.05)',
                marginBottom: 16,
              }}
            >
              <CircularRing
                percentage={selectedSubject.percentage}
                size={88}
                stroke={8}
                color={selectedSubject.percentage >= 75 ? '#10b981' : '#ef4444'}
                track="#e2e8f0"
                textColor="#0f172a"
              />
              <div>
                <div style={{ fontSize: '0.84rem', color: '#64748b', fontWeight: 600 }}>Attendance</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', margin: '4px 0' }}>
                  {selectedSubject.attended_classes} / {selectedSubject.total_classes} Classes
                </div>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: 999,
                    fontSize: '0.76rem',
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
              <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#3730a3', marginBottom: 4 }}>
                💡 Insight
              </div>
              <div style={{ fontSize: '0.88rem', color: '#312e81' }}>
                {selectedSubject.percentage >= 75
                  ? 'Your attendance is in great shape. Keep it up!'
                  : 'Attend upcoming sessions to stay above the 75% requirement.'}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => switchTab('scanner')}
                style={{
                  flex: '1 1 200px',
                  padding: '13px',
                  borderRadius: 12,
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.94rem',
                  cursor: 'pointer',
                }}
              >
                📷 Scan QR for {selectedSubject.subject_name}
              </button>
              <button
                type="button"
                onClick={() => switchTab('video')}
                style={{
                  flex: '1 1 200px',
                  padding: '13px',
                  borderRadius: 12,
                  border: 'none',
                  background: '#7c3aed',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.94rem',
                  cursor: 'pointer',
                }}
              >
                📹 Join Live Class
              </button>
            </div>
          </div>
        ) : activeTab === 'home' ? (
          /* ==================== HOME DASHBOARD ==================== */
          <div>
            {/* Greeting Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                marginBottom: 18,
              }}
            >
              <div>
                <h1 style={{ margin: 0, fontSize: isDesktop ? '1.9rem' : '1.8rem', fontWeight: 800, color: '#154fd6' }}>
                  Hello, {firstName} 👋
                </h1>
                <p style={{ margin: '2px 0 0', fontSize: '0.99rem', color: '#2f6fc9' }}>
                  {isOnTrack ? "Keep going! You're doing great." : 'Stay consistent to boost your score.'}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => switchTab('video')}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 12,
                    border: 'none',
                    background: '#7c3aed',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(124, 58, 237, 0.25)',
                  }}
                >
                  📹 Join Live Class
                </button>
                <button
                  type="button"
                  onClick={loadDashboard}
                  title="Refresh attendance"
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
                  🔄
                </button>
              </div>
            </div>

            {/* Responsive Top Summary Grid: 1 column on mobile, 2 columns on laptop */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop ? '1.35fr 1fr' : '1fr',
                gap: 16,
                marginBottom: 22,
              }}
            >
              {/* Dark Blue Hero Attendance Card */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #000001 0%, #1d4ed8 100%)',
                  borderRadius: 22,
                  padding: isDesktop ? '26px 28px' : '20px',
                  color: '#ffffff',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  boxShadow: '0 10px 24px rgba(30, 58, 138, 0.24)',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.84rem', opacity: 0.85, fontWeight: 600 }}>
                    Attendance Percentage
                  </div>
                  <div style={{ fontSize: isDesktop ? '2.5rem' : '2.1rem', fontWeight: 800, margin: '4px 0 8px' }}>
                    {loading ? '...' : `${overallPct}%`}
                  </div>
                  <span
                    style={{
                      display: 'inline-block',
                      background: isOnTrack ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.25)',
                      color: isOnTrack ? '#6ee7b7' : '#fca5a5',
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                    }}
                  >
                    ● {isOnTrack ? 'On Track' : 'Needs Focus'}
                  </span>
                </div>
                <CircularRing percentage={overallPct} size={isDesktop ? 92 : 78} stroke={8} color="#34d399" />
              </div>

              {/* Right Column: Attended / Missed + Quick Action Card */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, flex: 1 }}>
                  <div
                    style={{
                      background: '#ffffff',
                      borderRadius: 16,
                      padding: '16px',
                      boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
                      📅 Classes Attended
                    </div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                      {attended} <span style={{ fontSize: '0.88rem', color: '#94a3b8' }}>/ {total}</span>
                    </div>
                  </div>
                  <div
                    style={{
                      background: '#ffffff',
                      borderRadius: 16,
                      padding: '16px',
                      boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
                      ⏳ Missed / Left
                    </div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                      {remaining} <span style={{ fontSize: '0.84rem', color: '#94a3b8' }}>Classes</span>
                    </div>
                  </div>
                </div>

                {/* Live Video Class Banner Card */}
                <div
                  onClick={() => switchTab('video')}
                  style={{
                    background: 'linear-gradient(135deg, #6d28d9, #7c3aed)',
                    color: '#ffffff',
                    borderRadius: 16,
                    padding: '14px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    cursor: 'pointer',
                    boxShadow: '0 6px 16px rgba(109, 40, 217, 0.22)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.94rem' }}>Live Video Classroom</div>
                    <div style={{ fontSize: '0.78rem', opacity: 0.9 }}>
                      Enter your teacher's unique class key to join
                    </div>
                  </div>
                  <span
                    style={{
                      background: 'rgba(255,255,255,0.2)',
                      padding: '6px 12px',
                      borderRadius: 10,
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Join →
                  </span>
                </div>
              </div>
            </div>

            {/* Subject Overview Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: isDesktop ? '1.15rem' : '1rem', fontWeight: 800, color: '#0f172a' }}>
                Subject Overview
              </h3>
              <span style={{ fontSize: '0.84rem', color: '#2563eb', fontWeight: 700 }}>
                {subjects.length} Subjects
              </span>
            </div>

            {/* Responsive Subject Grid: Multi-column on laptop, single column on mobile */}
            {loading ? (
              <p style={{ textAlign: 'center', color: '#64748b', padding: '1rem' }}>Loading subjects...</p>
            ) : subjects.length === 0 ? (
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: 16,
                  padding: '24px',
                  textAlign: 'center',
                  color: '#64748b',
                  fontSize: '0.9rem',
                }}
              >
                No classes recorded yet. Open <strong>Scan QR</strong> to mark your first class!
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isDesktop ? 'repeat(auto-fill, minmax(290px, 1fr))' : '1fr',
                  gap: 12,
                }}
              >
                {subjects.map((sub, idx) => {
                  const color = SUBJECT_COLORS[idx % SUBJECT_COLORS.length];
                  return (
                    <div
                      key={idx}
                      onClick={() => setSelectedSubject(sub)}
                      style={{
                        background: '#ffffff',
                        borderRadius: 16,
                        padding: '14px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        cursor: 'pointer',
                        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                        border: '1px solid #f1f5f9',
                      }}
                    >
                      <div
                        style={{
                          width: 42,
                          height: 42,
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
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, gap: 8 }}>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: '0.92rem',
                              color: '#0f172a',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {sub.subject_name}
                          </span>
                          <span style={{ fontWeight: 700, fontSize: '0.85rem', color, flexShrink: 0 }}>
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
        ) : activeTab === 'video' ? (
          /* ==================== JOIN LIVE VIDEO CLASS TAB ==================== */
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <button
                type="button"
                onClick={() => switchTab('home')}
                style={{
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: '1px solid #d1d5db',
                  background: '#ffffff',
                  color: '#374151',
                  fontWeight: 600,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                ← Back to Dashboard
              </button>
            </div>
            <VideoConference apiUrl={baseUrl} token={token} user={studentUser} />
          </div>
        ) : activeTab === 'scanner' ? (
          /* ==================== QR SCANNER TAB ==================== */
          <div
            style={{
              maxWidth: 520,
              margin: '0 auto',
              background: '#ffffff',
              borderRadius: 20,
              padding: '20px',
              boxShadow: '0 4px 18px rgba(15, 23, 42, 0.06)',
            }}
          >
            <MobileQRScanner
              token={token}
              apiBase={baseUrl}
              onSuccess={() => {
                loadDashboard();
                setTimeout(() => switchTab('home'), 1500);
              }}
            />
          </div>
        ) : activeTab === 'services' ? (
          /* ==================== SERVICES & HISTORY TAB ==================== */
          <div>
            <h2 style={{ margin: '0 0 16px', fontSize: '1.3rem', fontWeight: 800, color: '#0f172a' }}>
              Services & Activity
            </h2>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktop ? 'repeat(3, 1fr)' : '1fr',
                gap: 12,
                marginBottom: 18,
              }}
            >
              {[
                {
                  icon: '📊',
                  title: 'Attendance Analytics',
                  sub: `Overall score: ${overallPct}% across ${subjects.length} subjects`,
                },
                {
                  icon: '🔔',
                  title: 'Low Attendance Alerts',
                  sub: isOnTrack ? 'All clear — above 75% threshold' : 'Warning — below 75% target',
                },
                {
                  icon: '🕒',
                  title: 'Recent Check-ins',
                  sub: `${recentHistory.length} recent scans recorded`,
                },
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    background: '#ffffff',
                    borderRadius: 16,
                    padding: '16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                  }}
                >
                  <span style={{ fontSize: '1.45rem' }}>{item.icon}</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', color: '#0f172a' }}>{item.title}</div>
                    <div style={{ fontSize: '0.82rem', color: '#64748b' }}>{item.sub}</div>
                  </div>
                </div>
              ))}
            </div>

            {recentHistory.length > 0 && (
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: 18,
                  padding: '18px',
                  marginBottom: 18,
                  boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                }}
              >
                <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#0f172a' }}>Recent Attendance Scans</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {recentHistory.map((item, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        background: '#f8fafc',
                        borderRadius: 10,
                        fontSize: '0.86rem',
                      }}
                    >
                      <strong style={{ color: '#0f172a' }}>{item.subject_name}</strong>
                      <span style={{ color: '#64748b' }}>
                        {new Date(item.scanned_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                background: '#eef2ff',
                borderRadius: 18,
                padding: '20px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '1.5rem', marginBottom: 4 }}>🏆</div>
              <div style={{ fontWeight: 800, color: '#1e3a8a', fontSize: '0.98rem' }}>Stay Consistent!</div>
              <div style={{ fontSize: '0.84rem', color: '#4338ca', marginTop: 4 }}>
                Your regular attendance today builds a better tomorrow.
              </div>
            </div>
          </div>
        ) : (
          /* ==================== PROFILE TAB ==================== */
          <div
            style={{
              maxWidth: 460,
              margin: '0 auto',
              background: '#ffffff',
              borderRadius: 20,
              padding: '28px 22px',
              textAlign: 'center',
              boxShadow: '0 4px 18px rgba(15, 23, 42, 0.05)',
            }}
          >
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: '50%',
                background: '#dbeafe',
                color: '#1d4ed8',
                fontSize: '1.7rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
              }}
            >
              {firstName[0]?.toUpperCase()}
            </div>
            <h2 style={{ margin: '0 0 4px', fontSize: '1.2rem', color: '#0f172a' }}>
              {user?.full_name || 'Student'}
            </h2>
            <p style={{ margin: '0 0 4px', fontSize: '0.88rem', color: '#64748b' }}>{user?.email}</p>
            {user?.roll_number && (
              <p style={{ margin: '0 0 18px', fontSize: '0.88rem', fontWeight: 700, color: '#2563eb' }}>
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

      {/* ==================== MOBILE BOTTOM NAVIGATION BAR ==================== */}
      {!isDesktop && (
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
            maxWidth: 480,
            margin: '0 auto',
            zIndex: 50,
            boxShadow: '0 -4px 16px rgba(15, 23, 42, 0.05)',
          }}
        >
          <button type="button" onClick={() => switchTab('home')} style={navBtnStyle(activeTab === 'home')}>
            <span>🏠</span>
            <span style={{ fontSize: '0.68rem' }}>Home</span>
          </button>

          <button type="button" onClick={() => switchTab('video')} style={navBtnStyle(activeTab === 'video')}>
            <span>📹</span>
            <span style={{ fontSize: '0.68rem' }}>Class</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('scanner')}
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

          <button type="button" onClick={() => switchTab('services')} style={navBtnStyle(activeTab === 'services')}>
            <span>⚡</span>
            <span style={{ fontSize: '0.68rem' }}>Services</span>
          </button>

          <button type="button" onClick={() => switchTab('profile')} style={navBtnStyle(activeTab === 'profile')}>
            <span>👤</span>
            <span style={{ fontSize: '0.68rem' }}>Profile</span>
          </button>
        </nav>
      )}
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