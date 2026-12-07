import { useState, useEffect } from 'react';
import {
  Home,
  BarChart2,
  QrCode,
  Bell,
  User,
  Calendar,
  Hourglass,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ArrowLeft,
  BookOpen,
  Lightbulb,
  Download,
  Trophy,
  LogOut,
} from 'lucide-react';
import MobileQRScanner from './MobileQRScanner';

export default function StudentDashboard({ user, token, apiBase = '', onLogout }) {
  const [tab, setTab] = useState('home'); // 'home' | 'analytics' | 'scan' | 'services' | 'profile'
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [stats, setStats] = useState({
    overallPercentage: 0,
    attendedClasses: 0,
    totalClasses: 0,
    remainingClasses: 0,
    subjects: [],
    recentHistory: [],
  });
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    try {
      const res = await fetch(`${apiBase}/api/student/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setStats(data);
    } catch {
      // Keep default state on network error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, [tab]);

  const pct = stats.overallPercentage;
  const isOnTrack = pct >= 75;
  const ringCircumference = 2 * Math.PI * 34;
  const ringOffset = ringCircumference - (Math.min(pct, 100) / 100) * ringCircumference;

  const subjectPalette = ['#8b5cf6', '#2563eb', '#10b981', '#f59e0b', '#ec4899'];

  // Subject Detail Drilldown View (Screen 3 in mockup)
  if (selectedSubject) {
    const subPct = selectedSubject.percentage;
    const subCirc = 2 * Math.PI * 42;
    const subOffset = subCirc - (subPct / 100) * subCirc;

    return (
      <div style={{ padding: '1.25rem 1.25rem 5.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1.25rem' }}>
          <button
            onClick={() => setSelectedSubject(null)}
            style={{ background: '#fff', border: 'none', borderRadius: 12, padding: 8, cursor: 'pointer' }}
          >
            <ArrowLeft size={20} />
          </button>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{selectedSubject.subject_name}</h2>
        </div>

        <div style={{ background: '#fff', borderRadius: 20, padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1.25rem', boxShadow: '0 2px 12px rgba(0,0,0,0.04)' }}>
          <svg width="100" height="100" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" stroke="#e2e8f0" strokeWidth="10" fill="none" />
            <circle
              cx="50"
              cy="50"
              r="42"
              stroke={subPct >= 75 ? '#10b981' : '#f59e0b'}
              strokeWidth="10"
              fill="none"
              strokeDasharray={subCirc}
              strokeDashoffset={subOffset}
              strokeLinecap="round"
              transform="rotate(-90 50 50)"
            />
            <text x="50" y="55" textAnchor="middle" fontSize="20" fontWeight="700" fill="#0f172a">
              {subPct}%
            </text>
          </svg>
          <div>
            <p style={{ fontWeight: 700, fontSize: '1.05rem' }}>Attendance</p>
            <p style={{ color: '#64748b', fontSize: '0.9rem', margin: '4px 0 8px' }}>
              {selectedSubject.attended_classes} / {selectedSubject.total_classes} Classes
            </p>
            <span
              style={{
                background: subPct >= 75 ? '#dcfce7' : '#fef3c7',
                color: subPct >= 75 ? '#15803d' : '#b45309',
                padding: '4px 12px',
                borderRadius: 999,
                fontSize: '0.78rem',
                fontWeight: 600,
              }}
            >
              {subPct >= 85 ? 'Excellent' : subPct >= 75 ? 'On Track' : 'Needs Attention'}
            </span>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 18, padding: '1rem', marginTop: '1rem', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ background: '#fef3c7', padding: 10, borderRadius: 12, color: '#d97706' }}>
            <Lightbulb size={20} />
          </div>
          <div>
            <p style={{ fontWeight: 700, fontSize: '0.92rem' }}>Insight</p>
            <p style={{ color: '#475569', fontSize: '0.85rem', marginTop: 2 }}>
              {subPct >= 75
                ? 'Your attendance is above the 75% threshold. Keep it up!'
                : 'Attend the next upcoming lectures to raise your attendance above 75%.'}
            </p>
          </div>
        </div>

        <button
          className="btn-primary"
          style={{ marginTop: '1.25rem' }}
          onClick={() => {
            setSelectedSubject(null);
            setTab('scan');
          }}
        >
          Scan QR for Next Class →
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '1.25rem 1.25rem 5.5rem', flex: 1 }}>
      {/* HOME TAB */}
      {tab === 'home' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                Hello, {user.full_name.split(' ')[0]} 👋
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: 2 }}>
                {isOnTrack ? "Keep going! You're doing great." : 'Stay consistent to reach 75%.'}
              </p>
            </div>
            <button
              onClick={() => setTab('services')}
              style={{ background: '#fff', border: 'none', borderRadius: 12, padding: 10, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}
            >
              <Bell size={20} color="#1e293b" />
            </button>
          </div>

          {/* Navy Hero Percentage Card */}
          <div className="hero-card">
            <div>
              <p style={{ fontSize: '0.85rem', color: '#cbd5e1' }}>Attendance Percentage</p>
              <h1 style={{ fontSize: '2.25rem', fontWeight: 800, marginTop: 4 }}>
                {loading ? '...' : `${pct}%`}
              </h1>
              <div
                className="status-badge"
                style={{
                  background: isOnTrack ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.22)',
                  color: isOnTrack ? '#6ee7b7' : '#fcd34d',
                }}
              >
                {isOnTrack ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                <span>{isOnTrack ? 'On Track' : 'Below 75%'}</span>
              </div>
            </div>

            <div style={{ position: 'relative', width: 84, height: 84 }}>
              <svg width="84" height="84" viewBox="0 0 84 84">
                <circle cx="42" cy="42" r="34" stroke="rgba(255,255,255,0.16)" strokeWidth="8" fill="none" />
                <circle
                  cx="42"
                  cy="42"
                  r="34"
                  stroke="#34d399"
                  strokeWidth="8"
                  fill="none"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  strokeLinecap="round"
                  transform="rotate(-90 42 42)"
                />
              </svg>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Calendar size={22} color="#ffffff" />
              </div>
            </div>
          </div>

          {/* Classes Attended vs Remaining */}
          <div className="stat-row">
            <div className="stat-box">
              <div style={{ background: '#dbeafe', color: '#2563eb', padding: 10, borderRadius: 12 }}>
                <Calendar size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.75rem', color: '#64748b' }}>Classes Attended</p>
                <p style={{ fontWeight: 700, fontSize: '1rem' }}>
                  {stats.attendedClasses} <span style={{ color: '#94a3b8', fontWeight: 500 }}>/ {stats.totalClasses}</span>
                </p>
              </div>
            </div>

            <div className="stat-box">
              <div style={{ background: '#e0e7ff', color: '#4f46e5', padding: 10, borderRadius: 12 }}>
                <Hourglass size={20} />
              </div>
              <div>
                <p style={{ fontSize: '0.75rem', color: '#64748b' }}>Missed</p>
                <p style={{ fontWeight: 700, fontSize: '1rem' }}>{stats.remainingClasses} Classes</p>
              </div>
            </div>
          </div>

          {/* Subject Overview List */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '1.35rem 0 0.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Subject Overview</h3>
            <button
              onClick={() => setTab('analytics')}
              style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}
            >
              View All →
            </button>
          </div>

          {stats.subjects.length === 0 ? (
            <div style={{ background: '#fff', borderRadius: 16, padding: '1.25rem', textAlign: 'center', color: '#64748b', fontSize: '0.9rem' }}>
              No lecture sessions recorded yet. Tap the center QR button below when your teacher starts class!
            </div>
          ) : (
            stats.subjects.map((sub, i) => {
              const color = subjectPalette[i % subjectPalette.length];
              return (
                <div key={sub.subject_name} className="subject-card" onClick={() => setSelectedSubject(sub)}>
                  <div style={{ background: `${color}18`, color, padding: 10, borderRadius: 12 }}>
                    <BookOpen size={20} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>{sub.subject_name}</span>
                      <span style={{ fontWeight: 700, fontSize: '0.88rem', color }}>{sub.percentage}%</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${sub.percentage}%`, background: color }} />
                    </div>
                  </div>
                  <ChevronRight size={18} color="#94a3b8" />
                </div>
              );
            })
          )}
        </>
      )}

      {/* SCANNER TAB */}
      {tab === 'scan' && (
        <div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1rem' }}>Scan Class QR</h2>
          <MobileQRScanner token={token} apiBase={apiBase} />
        </div>
      )}

      {/* ANALYTICS / RECENT LOGS TAB */}
      {tab === 'analytics' && (
        <div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1rem' }}>Recent Check-Ins</h2>
          {stats.recentHistory.length === 0 ? (
            <p style={{ color: '#64748b' }}>No check-ins recorded yet.</p>
          ) : (
            stats.recentHistory.map((item, idx) => (
              <div key={idx} className="subject-card" style={{ cursor: 'default' }}>
                <div style={{ background: '#dcfce7', color: '#16a34a', padding: 10, borderRadius: 12 }}>
                  <CheckCircle2 size={20} />
                </div>
                <div style={{ flex: 1 }}>
                  <p style={{ fontWeight: 600 }}>{item.subject_name}</p>
                  <p style={{ fontSize: '0.8rem', color: '#64748b' }}>
                    {new Date(item.scanned_at).toLocaleString()}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SERVICES TAB (Screen 4 in mockup) */}
      {tab === 'services' && (
        <div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1rem' }}>Services & Insights</h2>
          <div className="subject-card" onClick={() => setTab('analytics')}>
            <div style={{ background: '#dbeafe', color: '#2563eb', padding: 10, borderRadius: 12 }}>
              <BarChart2 size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ fontWeight: 600 }}>Attendance Analytics</p>
              <p style={{ fontSize: '0.8rem', color: '#64748b' }}>View detailed check-in logs</p>
            </div>
            <ChevronRight size={18} color="#94a3b8" />
          </div>

          <div className="subject-card" onClick={() => window.print()}>
            <div style={{ background: '#e0e7ff', color: '#4f46e5', padding: 10, borderRadius: 12 }}>
              <Download size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ fontWeight: 600 }}>Download Report</p>
              <p style={{ fontSize: '0.8rem', color: '#64748b' }}>Save attendance summary as PDF</p>
            </div>
            <ChevronRight size={18} color="#94a3b8" />
          </div>

          <div style={{ background: '#e0e7ff', borderRadius: 20, padding: '1.5rem', textAlign: 'center', marginTop: '1.25rem' }}>
            <Trophy size={32} color="#f59e0b" style={{ margin: '0 auto 8px' }} />
            <p style={{ fontWeight: 700, color: '#1e293b' }}>Stay Consistent!</p>
            <p style={{ fontSize: '0.85rem', color: '#475569', marginTop: 4 }}>
              Your hard work today builds a better tomorrow.
            </p>
          </div>
        </div>
      )}

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <div style={{ background: '#fff', borderRadius: 20, padding: '1.5rem', textAlign: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#dbeafe', color: '#1d4ed8', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', fontSize: '1.5rem', fontWeight: 700 }}>
            {user.full_name.charAt(0).toUpperCase()}
          </div>
          <h3 style={{ fontWeight: 700 }}>{user.full_name}</h3>
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>{user.email}</p>
          {user.roll_number && (
            <p style={{ marginTop: 6, fontSize: '0.85rem', fontWeight: 600, color: '#2563eb' }}>
              Roll No: {user.roll_number}
            </p>
          )}
          <button
            onClick={onLogout}
            style={{ marginTop: '1.5rem', width: '100%', padding: '0.85rem', borderRadius: 12, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          >
            <LogOut size={18} /> Sign Out
          </button>
        </div>
      )}

      {/* Bottom Floating Navigation Bar */}
      <nav className="bottom-nav">
        <button className={`nav-item ${tab === 'home' ? 'active' : ''}`} onClick={() => setTab('home')}>
          <Home size={20} />
          <span>Home</span>
        </button>
        <button className={`nav-item ${tab === 'analytics' ? 'active' : ''}`} onClick={() => setTab('analytics')}>
          <BarChart2 size={20} />
          <span>Analytics</span>
        </button>
        <button className="scan-fab" onClick={() => setTab('scan')} aria-label="Scan QR">
          <QrCode size={24} />
        </button>
        <button className={`nav-item ${tab === 'services' ? 'active' : ''}`} onClick={() => setTab('services')}>
          <Bell size={20} />
          <span>Services</span>
        </button>
        <button className={`nav-item ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
          <User size={20} />
          <span>Profile</span>
        </button>
      </nav>
    </div>
  );
}