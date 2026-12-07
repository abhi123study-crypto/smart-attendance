import { useState } from 'react';
import {
  GraduationCap,
  ArrowRight,
  Mail,
  Lock,
  User,
  Hash,
  Eye,
  EyeOff,
  LogOut,
  ArrowLeft,
} from 'lucide-react';
import './App.css';
import AdminQRDisplay from './components/AdminQRDisplay';
import StudentDashboard from './components/StudentDashboard';

const API_BASE = import.meta.env.VITE_API_URL || '';

export default function App() {
  const [screen, setScreen] = useState('welcome'); // 'welcome' | 'auth'
  const [role, setRole] = useState('student'); // 'student' | 'teacher'
  const [isRegister, setIsRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [auth, setAuth] = useState(() => {
    const saved = localStorage.getItem('attendance_auth');
    return saved ? JSON.parse(saved) : null;
  });

  const [form, setForm] = useState({ full_name: '', email: '', password: '', roll_number: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const payload = isRegister
        ? { ...form, role }
        : { email: form.email, password: form.password, expectedRole: role };

      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');

      localStorage.setItem('attendance_auth', JSON.stringify(data));
      setAuth(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('attendance_auth');
    setAuth(null);
    setScreen('welcome');
  };

  // 1. Logged-in Teacher Portal
  if (auth?.user?.role === 'teacher') {
    return (
      <div className="app-shell" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div>
            <p style={{ fontSize: '0.78rem', color: '#64748b' }}>Teacher Portal</p>
            <h3 style={{ fontWeight: 700 }}>{auth.user.full_name}</h3>
          </div>
          <button
            onClick={handleLogout}
            style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 10, padding: '8px 12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <LogOut size={16} /> Logout
          </button>
        </div>
        <AdminQRDisplay token={auth.token} apiBase={API_BASE} />
      </div>
    );
  }

  // 2. Logged-in Student Dashboard (Matches Mockup UI)
  if (auth?.user?.role === 'student') {
    return (
      <div className="app-shell">
        <StudentDashboard
          user={auth.user}
          token={auth.token}
          apiBase={API_BASE}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  // 3. Splash Screen (Screen 1 in Mockup)
  if (screen === 'welcome') {
    return (
      <div className="app-shell">
        <div className="wave-bg" style={{ textAlign: 'center' }}>
          <div
            style={{
              width: 84,
              height: 84,
              borderRadius: 24,
              background: 'linear-gradient(135deg, #2563eb, #1e40af)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem',
              boxShadow: '0 14px 28px rgba(37, 99, 235, 0.28)',
            }}
          >
            <GraduationCap size={44} />
          </div>

          <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
            Smart
            <br />
            Attendance
            <br />
            Tracker
          </h1>

          <p style={{ fontWeight: 600, color: '#1e293b', marginTop: '0.85rem', fontSize: '0.95rem' }}>
            Track. Monitor. Excel.
          </p>
          <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0.5rem auto 2.25rem', maxWidth: 260 }}>
            Stay on top of your attendance and academic progress.
          </p>

          <button
            className="btn-primary"
            onClick={() => {
              setIsRegister(true);
              setScreen('auth');
            }}
          >
            <span>Get Started</span>
            <ArrowRight size={18} />
          </button>

          <button
            onClick={() => {
              setIsRegister(false);
              setScreen('auth');
            }}
            style={{
              marginTop: '1.15rem',
              background: 'none',
              border: 'none',
              color: '#2563eb',
              fontWeight: 700,
              fontSize: '0.95rem',
              cursor: 'pointer',
            }}
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  // 4. Interactive Role-Based Login & Registration Screen
  return (
    <div className="app-shell">
      <div className="wave-bg" style={{ justifyContent: 'flex-start', paddingTop: '2.25rem' }}>
        <button
          onClick={() => {
            setScreen('welcome');
            setError('');
          }}
          style={{ width: 40, height: 40, borderRadius: 12, border: 'none', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', marginBottom: '1.25rem', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
        >
          <ArrowLeft size={20} />
        </button>

        <h2 style={{ fontSize: '1.55rem', fontWeight: 800, color: '#0f172a' }}>
          {isRegister ? 'Create Account' : 'Welcome Back'}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.9rem', margin: '4px 0 1.25rem' }}>
          {isRegister ? 'Register to start tracking attendance' : 'Sign in to access your portal'}
        </p>

        {/* Interactive Student vs Teacher Toggle */}
        <div className="role-pill-group">
          <button
            type="button"
            className={`role-pill ${role === 'student' ? 'active' : ''}`}
            onClick={() => {
              setRole('student');
              setError('');
            }}
          >
            Student Portal
          </button>
          <button
            type="button"
            className={`role-pill ${role === 'teacher' ? 'active' : ''}`}
            onClick={() => {
              setRole('teacher');
              setError('');
            }}
          >
            Teacher Portal
          </button>
        </div>

        {error && (
          <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '10px 14px', borderRadius: 12, fontSize: '0.85rem', marginBottom: '1rem', fontWeight: 500 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {isRegister && (
            <>
              <div className="input-group">
                <User size={18} color="#64748b" />
                <input
                  placeholder="Full Name"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              </div>

              {role === 'student' && (
                <div className="input-group">
                  <Hash size={18} color="#64748b" />
                  <input
                    placeholder="Roll Number (e.g., 2581202515)"
                    required
                    value={form.roll_number}
                    onChange={(e) => setForm({ ...form, roll_number: e.target.value })}
                  />
                </div>
              )}
            </>
          )}

          <div className="input-group">
            <Mail size={18} color="#64748b" />
            <input
              type="email"
              placeholder="Email Address"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>

          <div className="input-group">
            <Lock size={18} color="#64748b" />
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', display: 'flex' }}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <button type="submit" className="btn-primary" disabled={loading} style={{ marginTop: '0.5rem' }}>
            <span>{loading ? 'Please wait...' : isRegister ? `Register as ${role === 'student' ? 'Student' : 'Teacher'}` : 'Sign In'}</span>
            <ArrowRight size={18} />
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.88rem', color: '#475569' }}>
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError('');
            }}
            style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 700, cursor: 'pointer' }}
          >
            {isRegister ? 'Sign In' : 'Get Started'}
          </button>
        </p>
      </div>
    </div>
  );
}