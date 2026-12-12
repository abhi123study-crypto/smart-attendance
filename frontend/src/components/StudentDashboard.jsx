import { useEffect, useState } from 'react';

export default function StudentDashboard({ token, apiBase }) {
  const baseUrl = (apiBase || import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadDashboard() {
      try {
        const res = await fetch(`${baseUrl}/api/student/dashboard`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to load attendance data');
        if (isMounted) {
          setData(json);
          setError('');
        }
      } catch (err) {
        if (isMounted) setError(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    if (token) loadDashboard();
    else setLoading(false);

    return () => {
      isMounted = false;
    };
  }, [token, baseUrl]);

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '1.5rem', color: '#6b7280' }}>
        Loading your attendance summary...
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          maxWidth: 480,
          margin: '1rem auto',
          padding: '12px 14px',
          borderRadius: 10,
          background: '#fee2e2',
          color: '#991b1b',
          textAlign: 'center',
          fontSize: '0.9rem',
        }}
      >
        {error}
      </div>
    );
  }

  const subjects = Array.isArray(data?.subjects) ? data.subjects : [];
  const recentHistory = Array.isArray(data?.recentHistory) ? data.recentHistory : [];
  const overallPct = data?.overallPercentage ?? 0;
  const attended = data?.attendedClasses ?? 0;
  const total = data?.totalClasses ?? 0;

  return (
    <div style={{ maxWidth: 480, margin: '1rem auto', padding: '0 1rem 2rem' }}>
      {/* Overall Attendance Card */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e5e7eb',
          borderRadius: 14,
          padding: '1.25rem',
          marginBottom: 16,
          textAlign: 'center',
          boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
        }}
      >
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#2563eb' }}>
          OVERALL ATTENDANCE
        </div>
        <div style={{ fontSize: '2.2rem', fontWeight: 800, color: '#111827', margin: '4px 0' }}>
          {overallPct}%
        </div>
        <div style={{ fontSize: '0.88rem', color: '#4b5563' }}>
          Attended <strong>{attended}</strong> of <strong>{total}</strong> classes
        </div>
      </div>

      {/* Subject Breakdown */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e5e7eb',
          borderRadius: 14,
          padding: '1.25rem',
          marginBottom: 16,
        }}
      >
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#111827' }}>
          Subject-wise Attendance
        </h3>
        {subjects.length === 0 ? (
          <p style={{ color: '#6b7280', fontSize: '0.88rem', margin: 0 }}>
            No classes recorded yet.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {subjects.map((sub, idx) => (
              <li
                key={idx}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '9px 0',
                  borderBottom: idx < subjects.length - 1 ? '1px solid #f3f4f6' : 'none',
                  fontSize: '0.9rem',
                }}
              >
                <span style={{ fontWeight: 600, color: '#1f2937' }}>{sub.subject_name}</span>
                <span style={{ color: sub.percentage >= 75 ? '#16a34a' : '#dc2626', fontWeight: 700 }}>
                  {sub.attended_classes}/{sub.total_classes} ({sub.percentage}%)
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Recent Scans */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e5e7eb',
          borderRadius: 14,
          padding: '1.25rem',
        }}
      >
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem', color: '#111827' }}>
          Recent Check-ins
        </h3>
        {recentHistory.length === 0 ? (
          <p style={{ color: '#6b7280', fontSize: '0.88rem', margin: 0 }}>
            No attendance scans yet.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {recentHistory.map((item, idx) => (
              <li
                key={idx}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '8px 0',
                  borderBottom: idx < recentHistory.length - 1 ? '1px solid #f3f4f6' : 'none',
                  fontSize: '0.86rem',
                }}
              >
                <span style={{ fontWeight: 500 }}>{item.subject_name}</span>
                <span style={{ color: '#6b7280' }}>
                  {item.scanned_at ? new Date(item.scanned_at).toLocaleString() : '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}