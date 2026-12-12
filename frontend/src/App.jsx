import { useState } from 'react';
import AdminQRDisplay from './components/AdminQRDisplay';
import MobileQRScanner from './components/MobileQRScanner';
import StudentDashboard from './components/StudentDashboard';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '');
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
      return null;
    }
  });

  const [role, setRole] = useState('student'); // 'student' | 'teacher'
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'

  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verificationValue, setVerificationValue] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setSuccessMsg('');
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      if (mode === 'forgot') {
        const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            role,
            verificationValue,
            newPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not reset password');

        setSuccessMsg(data.message);
        setPassword('');
        setNewPassword('');
        setVerificationValue('');
        setMode('login');
        return;
      }

      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password, expectedRole: role }
          : {
              full_name: fullName,
              email,
              password,
              role,
              roll_number: role === 'student' ? rollNumber : null,
            };

      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');

      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken('');
    setUser(null);
    setPassword('');
    setError('');
    setSuccessMsg('');
  };

  // Logged-in Portal View
  if (token && user) {
    const isTeacher = user.role === 'teacher' || user.role === 'admin';
    return (
      <div style={{ minHeight: '100vh', background: '#f3f4f6', fontFamily: 'system-ui, sans-serif' }}>
        <header
          style={{
            background: '#ffffff',
            borderBottom: '1px solid #e5e7eb',
            padding: '12px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#2563eb' }}>
              {isTeacher ? 'TEACHER PORTAL' : 'STUDENT PORTAL'}
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#111827' }}>
              {user.full_name}
              {!isTeacher && user.roll_number ? ` • Roll: ${user.roll_number}` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            style={{
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid #d1d5db',
              background: '#ffffff',
              color: '#374151',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Logout
          </button>
        </header>

        <main style={{ padding: '1rem 0' }}>
          {isTeacher ? (
            <AdminQRDisplay token={token} apiBase={API_BASE} />
          ) : (
            <div>
              <MobileQRScanner
                token={token}
                apiBase={API_BASE}
                onSuccess={() => setDashboardRefreshKey((k) => k + 1)}
              />
              <StudentDashboard
                key={dashboardRefreshKey}
                token={token}
                apiBase={API_BASE}
              />
            </div>
          )}
        </main>
      </div>
    );
  }

  // Login / Register / Forgot Password View
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f3f4f6',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#ffffff',
          borderRadius: 16,
          padding: '1.75rem',
          boxShadow: '0 8px 28px rgba(0,0,0,0.08)',
        }}
      >
        <h1 style={{ textAlign: 'center', fontSize: '1.45rem', margin: '0 0 6px', color: '#111827' }}>
          Smart QR Attendance
        </h1>
        <p style={{ textAlign: 'center', fontSize: '0.88rem', color: '#6b7280', margin: '0 0 18px' }}>
          {mode === 'login'
            ? 'Sign in to your portal'
            : mode === 'register'
            ? 'Create a new account'
            : 'Verify your details to set a new password'}
        </p>

        {/* Role Selector */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            onClick={() => {
              setRole('student');
              setError('');
            }}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 10,
              border: role === 'student' ? '2px solid #2563eb' : '1px solid #d1d5db',
              background: role === 'student' ? '#eff6ff' : '#ffffff',
              color: role === 'student' ? '#1d4ed8' : '#374151',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Student
          </button>
          <button
            type="button"
            onClick={() => {
              setRole('teacher');
              setError('');
            }}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 10,
              border: role === 'teacher' ? '2px solid #2563eb' : '1px solid #d1d5db',
              background: role === 'teacher' ? '#eff6ff' : '#ffffff',
              color: role === 'teacher' ? '#1d4ed8' : '#374151',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Teacher
          </button>
        </div>

        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#991b1b',
              padding: '10px 12px',
              borderRadius: 8,
              fontSize: '0.86rem',
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        {successMsg && (
          <div
            style={{
              background: '#dcfce7',
              color: '#166534',
              padding: '10px 12px',
              borderRadius: 8,
              fontSize: '0.86rem',
              marginBottom: 14,
              fontWeight: 600,
            }}
          >
            {successMsg}
          </div>
        )}

        <form onSubmit={handleAuthSubmit}>
          {mode === 'register' && (
            <>
              <input
                type="text"
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                style={inputStyle}
              />
              {role === 'student' && (
                <input
                  type="text"
                  placeholder="Roll Number (e.g., 21CS104)"
                  value={rollNumber}
                  onChange={(e) => setRollNumber(e.target.value)}
                  required
                  style={inputStyle}
                />
              )}
            </>
          )}

          <input
            type="email"
            placeholder="Registered Email Address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={inputStyle}
          />

          {mode === 'forgot' ? (
            <>
              <input
                type="text"
                placeholder={
                  role === 'student'
                    ? 'Enter your Registered Roll Number'
                    : 'Enter your Registered Full Name'
                }
                value={verificationValue}
                onChange={(e) => setVerificationValue(e.target.value)}
                required
                style={inputStyle}
              />
              <input
                type="password"
                placeholder="New Password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                style={inputStyle}
              />
            </>
          ) : (
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={inputStyle}
            />
          )}

          {mode === 'login' && (
            <div style={{ textAlign: 'right', marginBottom: 14, marginTop: -4 }}>
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#2563eb',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Forgot Password?
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: 10,
              border: 'none',
              background: '#2563eb',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.96rem',
              cursor: 'pointer',
            }}
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? `Login as ${role === 'teacher' ? 'Teacher' : 'Student'}`
              : mode === 'register'
              ? `Register as ${role === 'teacher' ? 'Teacher' : 'Student'}`
              : 'Reset Password'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 16, fontSize: '0.88rem', color: '#4b5563' }}>
          {mode === 'login' ? (
            <>
              Don&apos;t have an account?{' '}
              <button type="button" onClick={() => switchMode('register')} style={linkBtnStyle}>
                Register
              </button>
            </>
          ) : (
            <>
              Remembered your password?{' '}
              <button type="button" onClick={() => switchMode('login')} style={linkBtnStyle}>
                Back to Login
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const inputStyle = {
  width: '100%',
  padding: '11px 13px',
  borderRadius: 10,
  border: '1px solid #d1d5db',
  fontSize: '0.92rem',
  marginBottom: 12,
  boxSizing: 'border-box',
};

const linkBtnStyle = {
  background: 'none',
  border: 'none',
  color: '#2563eb',
  fontWeight: 700,
  cursor: 'pointer',
  padding: 0,
  fontSize: '0.88rem',
};