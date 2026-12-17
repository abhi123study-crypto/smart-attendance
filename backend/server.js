require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json());

const pool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }
    : {
        user: process.env.DB_USER || 'postgres',
        host: process.env.DB_HOST || 'localhost',
        database: process.env.DB_NAME || 'attendance_db',
        password: process.env.DB_PASSWORD,
        port: process.env.DB_PORT || 5432,
      }
);

const JWT_SECRET = process.env.JWT_SECRET || 'smart_attendance_prod_secret_2026';

// Automatically align schema, defaults & video meeting tables on startup
async function ensureSchema() {
  try {
    await pool.query(`
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
      ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'member', 'teacher', 'student'));
      ALTER TABLE users ADD COLUMN IF NOT EXISTS roll_number VARCHAR(50);

      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS teacher_id UUID REFERENCES users(user_id) ON DELETE SET NULL;
      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS title VARCHAR(100) DEFAULT 'Lecture Session';
      ALTER TABLE sessions ALTER COLUMN title SET DEFAULT 'Lecture Session';
      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS subject_name VARCHAR(100) DEFAULT 'General Lecture';
      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS qr_secret TEXT DEFAULT 'default_qr_secret';
      ALTER TABLE sessions ALTER COLUMN qr_secret SET DEFAULT 'default_qr_secret';
      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

      CREATE TABLE IF NOT EXISTS meetings (
        meeting_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        room_code VARCHAR(20) UNIQUE NOT NULL,
        teacher_id UUID REFERENCES users(user_id) ON DELETE CASCADE,
        subject_name VARCHAR(100) DEFAULT 'Live Class',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      ALTER TABLE meetings ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES sessions(session_id) ON DELETE SET NULL;

      CREATE TABLE IF NOT EXISTS meeting_participants (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        meeting_id UUID REFERENCES meetings(meeting_id) ON DELETE CASCADE,
        student_id UUID REFERENCES users(user_id) ON DELETE CASCADE,
        status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'removed')),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (meeting_id, student_id)
      );
    `);

    const legacyCols = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'sessions'
        AND is_nullable = 'NO'
        AND column_default IS NULL
        AND column_name <> 'session_id'
    `);
    for (const row of legacyCols.rows) {
      await pool.query(`ALTER TABLE sessions ALTER COLUMN "${row.column_name}" DROP NOT NULL`);
    }

    console.log('Database schema & meeting tables verified');
  } catch (err) {
    console.error('Schema check warning:', err.message);
  }
}
ensureSchema();

function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Role-based JWT Auth Middleware
function authenticateRole(requiredRole) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Not logged in. Please log in again.' });
    }
    const rawToken = authHeader.split(' ')[1]?.trim();
    if (!rawToken || rawToken === 'null' || rawToken === 'undefined') {
      return res.status(401).json({ error: 'Login session missing. Please log in again.' });
    }
    try {
      const decoded = jwt.verify(rawToken, JWT_SECRET);
      const userRole =
        decoded.role === 'admin' ? 'teacher' : decoded.role === 'member' ? 'student' : decoded.role;
      if (requiredRole && userRole !== requiredRole) {
        return res.status(403).json({ error: `Access restricted to ${requiredRole}s only.` });
      }
      req.user = { ...decoded, role: userRole };
      next();
    } catch {
      return res.status(401).json({
        error: 'Your login session expired or mismatched server key. Please log out and log in again.',
      });
    }
  };
}

// 1. Register Teacher or Student
app.post('/api/auth/register', async (req, res) => {
  const { full_name, email, password, role, roll_number } = req.body;
  const cleanName = (full_name || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanRoll = (roll_number || '').trim() || null;

  if (!cleanName || !cleanEmail || !password || !['teacher', 'student'].includes(role)) {
    return res.status(400).json({ error: 'Name, email, password, and valid role are required.' });
  }
  try {
    const existing = await pool.query(
      'SELECT user_id FROM users WHERE LOWER(TRIM(email)) = $1',
      [cleanEmail]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'This email is already registered. Please log in instead.' });
    }

    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, roll_number)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING user_id AS id, full_name, email, role, roll_number`,
      [cleanName, cleanEmail, hash, role, role === 'student' ? cleanRoll : null]
    );
    const user = result.rows[0];
    const token = jwt.sign({ id: user.id, role: user.role, name: user.full_name }, JWT_SECRET, {
      expiresIn: '7d',
    });
    res.json({ token, user });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email or Roll Number already registered.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// 2. Role-Enforced Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password, expectedRole } = req.body;
  const cleanEmail = (email || '').trim().toLowerCase();

  if (!cleanEmail || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const result = await pool.query(
      'SELECT * FROM users WHERE LOWER(TRIM(email)) = $1 LIMIT 1',
      [cleanEmail]
    );
    const user = result.rows[0];
    if (!user || !user.password_hash) {
      return res.status(401).json({ error: 'No account found with this email.' });
    }

    const normalizedRole =
      user.role === 'admin' ? 'teacher' : user.role === 'member' ? 'student' : user.role;

    if (expectedRole && normalizedRole !== expectedRole) {
      return res.status(403).json({
        error: `This email is registered as a ${normalizedRole}. Switch to the ${normalizedRole} login tab.`,
      });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Incorrect password for this email.' });
    }

    const token = jwt.sign(
      { id: user.user_id, role: normalizedRole, name: user.full_name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.json({
      token,
      user: {
        id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        role: normalizedRole,
        roll_number: user.roll_number,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3A. Teacher: Start a New Named Class Session
app.post('/api/sessions/start', authenticateRole('teacher'), async (req, res) => {
  const className = (req.body.subject || '').trim() || 'General Lecture';
  try {
    await pool.query(
      'UPDATE sessions SET is_active = FALSE WHERE teacher_id = $1 AND is_active = TRUE',
      [req.user.id]
    );

    const secret = crypto.randomBytes(24).toString('hex');
    const sessionRes = await pool.query(
      `INSERT INTO sessions (teacher_id, title, subject_name, qr_secret, is_active)
       VALUES ($1, $2, $2, $3, TRUE)
       RETURNING *`,
      [req.user.id, className, secret]
    );
    const session = sessionRes.rows[0];
    const qrToken = jwt.sign(
      { sessionId: session.session_id, teacherId: req.user.id },
      JWT_SECRET,
      { expiresIn: '45s' }
    );

    res.json({
      token: qrToken,
      sessionId: session.session_id,
      subject: session.subject_name,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3B. Teacher: End Active Class Session
app.post('/api/sessions/end', authenticateRole('teacher'), async (req, res) => {
  try {
    await pool.query(
      'UPDATE sessions SET is_active = FALSE WHERE teacher_id = $1 AND is_active = TRUE',
      [req.user.id]
    );
    res.json({ message: 'Class session ended.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3C. Teacher: Refresh Rotating QR Token (45s JWT validity for 30s UI cycle)
app.get('/api/qr-token', authenticateRole('teacher'), async (req, res) => {
  try {
    const sessionRes = await pool.query(
      'SELECT * FROM sessions WHERE teacher_id = $1 AND is_active = TRUE ORDER BY created_at DESC LIMIT 1',
      [req.user.id]
    );
    if (sessionRes.rows.length === 0) {
      return res.json({ active: false, token: null, subject: null });
    }
    const session = sessionRes.rows[0];
    const qrToken = jwt.sign(
      { sessionId: session.session_id, teacherId: req.user.id },
      JWT_SECRET,
      { expiresIn: '45s' }
    );
    res.json({
      active: true,
      token: qrToken,
      sessionId: session.session_id,
      subject: session.subject_name || session.title,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Student: Verify QR Scan & Log Attendance
app.post('/api/mark-attendance', authenticateRole('student'), async (req, res) => {
  let rawQr = (req.body.qrToken || req.body.token || '').trim();
  if (!rawQr) {
    return res.status(400).json({ error: 'No QR code data received by server.' });
  }

  if (rawQr.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawQr);
      rawQr = (parsed.qrToken || parsed.token || '').trim();
    } catch {
      // Keep rawQr as-is
    }
  }

  try {
    const decodedQr = jwt.verify(rawQr, JWT_SECRET);
    const sessionRes = await pool.query('SELECT * FROM sessions WHERE session_id = $1', [
      decodedQr.sessionId,
    ]);
    const session = sessionRes.rows[0];
    if (!session || !session.is_active) {
      return res.status(400).json({ error: 'This class session has already ended.' });
    }

    const { latitude, longitude } = req.body;
    if (session.room_lat && session.room_lng && latitude && longitude) {
      const dist = getDistanceMeters(session.room_lat, session.room_lng, latitude, longitude);
      if (dist > (session.radius_meters || 50)) {
        return res.status(403).json({ error: `Outside classroom range (${Math.round(dist)}m away).` });
      }
    }

    await pool.query(
      `INSERT INTO attendance_logs (session_id, student_id, student_lat, student_lng)
       VALUES ($1, $2, $3, $4)`,
      [session.session_id, req.user.id, latitude || null, longitude || null]
    );
    res.json({ message: `Attendance recorded for ${req.user.name}!` });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(400).json({ error: 'QR code expired (over 45s old). Please scan the new QR code.' });
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Attendance already marked for this class!' });
    }
    return res.status(400).json({ error: `QR verification failed: ${err.message}` });
  }
});

// 5. Teacher: Live Attendance Stats (All Registered Students, Present, Absent)
app.get('/api/session-logs', authenticateRole('teacher'), async (req, res) => {
  try {
    const allStudentsRes = await pool.query(
      `SELECT user_id, full_name, roll_number, email
       FROM users
       WHERE role IN ('student', 'member')
       ORDER BY roll_number ASC NULLS LAST, full_name ASC`
    );

    const sessionRes = await pool.query(
      'SELECT * FROM sessions WHERE teacher_id = $1 AND is_active = TRUE ORDER BY created_at DESC LIMIT 1',
      [req.user.id]
    );
    const activeSession = sessionRes.rows[0] || null;

    let presentStudents = [];
    if (activeSession) {
      const logs = await pool.query(
        `SELECT u.user_id, u.full_name, u.roll_number, u.email, a.scanned_at
         FROM attendance_logs a
         JOIN users u ON a.student_id = u.user_id
         WHERE a.session_id = $1
         ORDER BY a.scanned_at DESC`,
        [activeSession.session_id]
      );
      presentStudents = logs.rows;
    }

    const presentIds = new Set(presentStudents.map((s) => s.user_id));
    const remainingStudents = allStudentsRes.rows.filter((s) => !presentIds.has(s.user_id));

    res.json({
      activeSession: activeSession
        ? {
            sessionId: activeSession.session_id,
            subject: activeSession.subject_name || activeSession.title,
          }
        : null,
      totalStudents: allStudentsRes.rows.length,
      presentCount: presentStudents.length,
      remainingCount: remainingStudents.length,
      presentStudents,
      remainingStudents,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5B. Teacher: List Every Class Session Taken
app.get('/api/sessions/history', authenticateRole('teacher'), async (req, res) => {
  try {
    const totalRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM users WHERE role IN ('student', 'member')`
    );
    const totalStudents = totalRes.rows[0]?.total || 0;

    const sessionsRes = await pool.query(
      `SELECT
         s.session_id,
         COALESCE(s.subject_name, s.title, 'General Lecture') AS subject,
         s.created_at,
         s.is_active,
         COUNT(DISTINCT a.student_id)::int AS present_count
       FROM sessions s
       LEFT JOIN attendance_logs a ON s.session_id = a.session_id
       WHERE s.teacher_id = $1
       GROUP BY s.session_id
       ORDER BY s.created_at DESC`,
      [req.user.id]
    );

    const sessions = sessionsRes.rows.map((row) => ({
      sessionId: row.session_id,
      subject: row.subject,
      createdAt: row.created_at,
      isActive: row.is_active,
      totalStudents,
      presentCount: row.present_count,
      absentCount: Math.max(totalStudents - row.present_count, 0),
    }));

    res.json({ sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5C. Teacher: Detailed Present & Absent Records for a Specific Class Session
app.get('/api/sessions/:sessionId/records', authenticateRole('teacher'), async (req, res) => {
  const { sessionId } = req.params;
  try {
    const sessionRes = await pool.query(
      `SELECT * FROM sessions WHERE session_id = $1 AND teacher_id = $2 LIMIT 1`,
      [sessionId, req.user.id]
    );
    const session = sessionRes.rows[0];
    if (!session) {
      return res.status(404).json({ error: 'Class session not found.' });
    }

    const allStudentsRes = await pool.query(
      `SELECT user_id, full_name, roll_number, email
       FROM users
       WHERE role IN ('student', 'member')
       ORDER BY roll_number ASC NULLS LAST, full_name ASC`
    );

    const logsRes = await pool.query(
      `SELECT u.user_id, u.full_name, u.roll_number, u.email, a.scanned_at
       FROM attendance_logs a
       JOIN users u ON a.student_id = u.user_id
       WHERE a.session_id = $1
       ORDER BY a.scanned_at ASC`,
      [session.session_id]
    );

    const presentStudents = logsRes.rows;
    const presentIds = new Set(presentStudents.map((s) => s.user_id));
    const absentStudents = allStudentsRes.rows.filter((s) => !presentIds.has(s.user_id));

    res.json({
      session: {
        sessionId: session.session_id,
        subject: session.subject_name || session.title || 'General Lecture',
        createdAt: session.created_at,
        isActive: session.is_active,
      },
      totalStudents: allStudentsRes.rows.length,
      presentCount: presentStudents.length,
      absentCount: absentStudents.length,
      presentStudents,
      absentStudents,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Student: Attendance Percentage & Subject Breakdown
app.get('/api/student/dashboard', authenticateRole('student'), async (req, res) => {
  try {
    const subjectStats = await pool.query(
      `SELECT 
         COALESCE(s.subject_name, s.title, 'General Lecture') AS subject_name,
         COUNT(DISTINCT s.session_id)::int AS total_classes,
         COUNT(DISTINCT a.session_id)::int AS attended_classes
       FROM sessions s
       LEFT JOIN attendance_logs a 
         ON s.session_id = a.session_id AND a.student_id = $1
       GROUP BY COALESCE(s.subject_name, s.title, 'General Lecture')
       ORDER BY subject_name ASC`,
      [req.user.id]
    );

    const historyRes = await pool.query(
      `SELECT COALESCE(s.subject_name, s.title, 'General Lecture') AS subject_name, a.scanned_at
       FROM attendance_logs a
       JOIN sessions s ON a.session_id = s.session_id
       WHERE a.student_id = $1
       ORDER BY a.scanned_at DESC
       LIMIT 15`,
      [req.user.id]
    );

    const subjects = subjectStats.rows.map((row) => {
      const pct = row.total_classes > 0 ? Math.round((row.attended_classes / row.total_classes) * 100) : 0;
      return { ...row, percentage: pct };
    });

    const totalClasses = subjects.reduce((sum, s) => sum + s.total_classes, 0);
    const attendedClasses = subjects.reduce((sum, s) => sum + s.attended_classes, 0);
    const overallPercentage =
      totalClasses > 0 ? Number(((attendedClasses / totalClasses) * 100).toFixed(1)) : 0;

    res.json({
      overallPercentage,
      attendedClasses,
      totalClasses,
      remainingClasses: Math.max(totalClasses - attendedClasses, 0),
      subjects,
      recentHistory: historyRes.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Teacher: Student Performance & NC/DC Report (Normal >= 75%, NC 60-74.9%, DC < 60%)
app.get('/api/teacher/attendance-report', authenticateRole('teacher'), async (req, res) => {
  try {
    const subjectsRes = await pool.query(`
      SELECT DISTINCT COALESCE(subject_name, title, 'General Lecture') AS subject_name
      FROM sessions
      ORDER BY subject_name ASC
    `);
    const subjects = subjectsRes.rows.map((r) => r.subject_name);

    const studentsRes = await pool.query(`
      SELECT user_id, full_name, roll_number, email
      FROM users
      WHERE role IN ('student', 'member')
      ORDER BY roll_number ASC NULLS LAST, full_name ASC
    `);

    const totalsRes = await pool.query(`
      SELECT COALESCE(subject_name, title, 'General Lecture') AS subject_name,
             COUNT(DISTINCT session_id)::int AS total_classes
      FROM sessions
      GROUP BY COALESCE(subject_name, title, 'General Lecture')
    `);
    const subjectTotals = {};
    totalsRes.rows.forEach((r) => {
      subjectTotals[r.subject_name] = r.total_classes;
    });

    const attendedRes = await pool.query(`
      SELECT a.student_id,
             COALESCE(s.subject_name, s.title, 'General Lecture') AS subject_name,
             COUNT(DISTINCT a.session_id)::int AS attended_classes
      FROM attendance_logs a
      JOIN sessions s ON a.session_id = s.session_id
      GROUP BY a.student_id, COALESCE(s.subject_name, s.title, 'General Lecture')
    `);

    const attendedMap = {};
    attendedRes.rows.forEach((r) => {
      if (!attendedMap[r.student_id]) attendedMap[r.student_id] = {};
      attendedMap[r.student_id][r.subject_name] = r.attended_classes;
    });

    const totalAllClasses = Object.values(subjectTotals).reduce((a, b) => a + b, 0);

    const report = studentsRes.rows.map((student) => {
      const subjectBreakdown = {};
      let totalAttended = 0;

      subjects.forEach((sub) => {
        const total = subjectTotals[sub] || 0;
        const attended = attendedMap[student.user_id]?.[sub] || 0;
        totalAttended += attended;
        const pct = total > 0 ? Number(((attended / total) * 100).toFixed(1)) : 0;
        subjectBreakdown[sub] = { attended, total, percentage: pct };
      });

      const overallPercentage =
        totalAllClasses > 0 ? Number(((totalAttended / totalAllClasses) * 100).toFixed(1)) : 0;

      let status = 'Normal';
      if (overallPercentage < 60) status = 'DC';
      else if (overallPercentage < 75) status = 'NC';

      return {
        user_id: student.user_id,
        roll_number: student.roll_number || 'N/A',
        full_name: student.full_name,
        email: student.email,
        total_attended: totalAttended,
        total_classes: totalAllClasses,
        overall_percentage: overallPercentage,
        status,
        subjects: subjectBreakdown,
      };
    });

    res.json({ subjects, report });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 8. CUSTOM WEBRTC VIDEO CONFERENCE + LIVE ATTENDANCE POPUP
// ==========================================

// 8A. Teacher: Create Video Class & Generate Unique Key
app.post('/api/meetings/create', authenticateRole('teacher'), async (req, res) => {
  const subject = (req.body.subject || 'Live Class').trim();
  const roomCode = 'CLS-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  try {
    await pool.query('UPDATE meetings SET is_active = FALSE WHERE teacher_id = $1 AND is_active = TRUE', [
      req.user.id,
    ]);
    const result = await pool.query(
      `INSERT INTO meetings (room_code, teacher_id, subject_name, is_active)
       VALUES ($1, $2, $3, TRUE) RETURNING *`,
      [roomCode, req.user.id, subject]
    );
    res.json({ meeting: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8B. Teacher: Get Currently Active Video Class (persists across refresh)
app.get('/api/meetings/active', authenticateRole('teacher'), async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM meetings WHERE teacher_id = $1 AND is_active = TRUE ORDER BY created_at DESC LIMIT 1',
      [req.user.id]
    );
    res.json({ meeting: result.rows[0] || null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8C. Teacher: End Active Video Class & Disconnect Everyone
app.post('/api/meetings/:code/end', authenticateRole('teacher'), async (req, res) => {
  const roomCode = req.params.code.toUpperCase();
  try {
    const meetingRes = await pool.query(
      'UPDATE meetings SET is_active = FALSE WHERE room_code = $1 AND teacher_id = $2 RETURNING session_id',
      [roomCode, req.user.id]
    );
    const linkedSessionId = meetingRes.rows[0]?.session_id;
    if (linkedSessionId) {
      await pool.query('UPDATE sessions SET is_active = FALSE WHERE session_id = $1', [linkedSessionId]);
    }

    io.to(roomCode).emit('meeting-ended');
    io.in(roomCode).socketsLeave(roomCode);
    res.json({ message: 'Video class ended.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8D. Student: Enter Unique Key to Request Joining (Strict Waiting Room + 60-Student Cap)
app.post('/api/meetings/request-join', authenticateRole('student'), async (req, res) => {
  const roomCode = (req.body.roomCode || '').trim().toUpperCase();
  if (!roomCode) {
    return res.status(400).json({ error: 'Please enter the unique class key.' });
  }
  try {
    const meetingRes = await pool.query('SELECT * FROM meetings WHERE room_code = $1 AND is_active = TRUE', [
      roomCode,
    ]);
    if (meetingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Invalid or ended class key.' });
    }
    const meeting = meetingRes.rows[0];

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS active_count FROM meeting_participants
       WHERE meeting_id = $1 AND status = 'approved'`,
      [meeting.meeting_id]
    );
    if (countRes.rows[0].active_count >= 60) {
      return res.status(403).json({ error: 'Class is full (maximum 60 students reached).' });
    }

    // Always place student into waiting room ('pending') unless permanently removed by teacher
    const partRes = await pool.query(
      `INSERT INTO meeting_participants (meeting_id, student_id, status)
       VALUES ($1, $2, 'pending')
       ON CONFLICT (meeting_id, student_id)
       DO UPDATE SET status = CASE
         WHEN meeting_participants.status = 'removed' THEN 'removed'
         ELSE 'pending'
       END,
       updated_at = NOW()
       RETURNING status`,
      [meeting.meeting_id, req.user.id]
    );

    io.to(roomCode).emit('lobby-updated');
    res.json({ status: partRes.rows[0].status, subject: meeting.subject_name, roomCode });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8E. Student: Poll Approval / Removal Status
app.get('/api/meetings/:code/status', authenticateRole('student'), async (req, res) => {
  try {
    const meetingRes = await pool.query('SELECT * FROM meetings WHERE room_code = $1', [
      req.params.code.toUpperCase(),
    ]);
    if (meetingRes.rows.length === 0 || !meetingRes.rows[0].is_active) {
      return res.json({ status: 'ended' });
    }
    const partRes = await pool.query(
      'SELECT status FROM meeting_participants WHERE meeting_id = $1 AND student_id = $2',
      [meetingRes.rows[0].meeting_id, req.user.id]
    );
    res.json({
      status: partRes.rows[0]?.status || 'pending',
      subject: meetingRes.rows[0].subject_name,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8F. Teacher: List Waiting Requests, Approved Students & Attendance Marked Status
app.get('/api/meetings/:code/participants', authenticateRole('teacher'), async (req, res) => {
  try {
    const meetingRes = await pool.query('SELECT * FROM meetings WHERE room_code = $1 AND teacher_id = $2', [
      req.params.code.toUpperCase(),
      req.user.id,
    ]);
    if (meetingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    const meeting = meetingRes.rows[0];

    const parts = await pool.query(
      `SELECT u.user_id, u.full_name, u.roll_number, p.status,
              CASE WHEN a.student_id IS NOT NULL THEN TRUE ELSE FALSE END AS attendance_marked
       FROM meeting_participants p
       JOIN users u ON p.student_id = u.user_id
       LEFT JOIN attendance_logs a
         ON a.session_id = $2 AND a.student_id = u.user_id
       WHERE p.meeting_id = $1
       ORDER BY p.updated_at DESC`,
      [meeting.meeting_id, meeting.session_id || null]
    );
    res.json({ participants: parts.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8G. Teacher: Approve, Reject, or Immediately Kick/Remove a Student
app.post('/api/meetings/:code/manage', authenticateRole('teacher'), async (req, res) => {
  const { studentId, action } = req.body;
  const roomCode = req.params.code.toUpperCase();
  if (!['approved', 'rejected', 'removed'].includes(action)) {
    return res.status(400).json({ error: 'Invalid action.' });
  }
  try {
    const meetingRes = await pool.query('SELECT * FROM meetings WHERE room_code = $1 AND teacher_id = $2', [
      roomCode,
      req.user.id,
    ]);
    if (meetingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Meeting not found.' });
    }
    const meetingId = meetingRes.rows[0].meeting_id;

    if (action === 'approved') {
      const countRes = await pool.query(
        `SELECT COUNT(*)::int AS active_count FROM meeting_participants
         WHERE meeting_id = $1 AND status = 'approved'`,
        [meetingId]
      );
      if (countRes.rows[0].active_count >= 60) {
        return res.status(403).json({ error: 'Class is full (maximum 60 students reached).' });
      }
    }

    await pool.query(
      `UPDATE meeting_participants SET status = $1, updated_at = NOW()
       WHERE meeting_id = $2 AND student_id = $3`,
      [action, meetingId, studentId]
    );

    if (action === 'removed') {
      const socketsInRoom = await io.in(roomCode).fetchSockets();
      for (const s of socketsInRoom) {
        if (String(s.user?.id) === String(studentId)) {
          s.emit('kicked');
          s.leave(roomCode);
          io.to(roomCode).emit('peer-left', { socketId: s.id });
        }
      }
    }

    io.to(roomCode).emit('lobby-updated');
    res.json({ message: `Student ${action}.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8H. Teacher: Send Timed Attendance Check Popup to All Students in Video Class
app.post('/api/meetings/:code/attendance-popup', authenticateRole('teacher'), async (req, res) => {
  const roomCode = req.params.code.toUpperCase();
  const durationSec = Math.min(Math.max(Number(req.body.durationSeconds) || 90, 20), 300);

  try {
    const meetingRes = await pool.query(
      'SELECT * FROM meetings WHERE room_code = $1 AND teacher_id = $2 AND is_active = TRUE',
      [roomCode, req.user.id]
    );
    if (meetingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Active video class not found.' });
    }
    const meeting = meetingRes.rows[0];

    let sessionId = meeting.session_id;
    if (!sessionId) {
      const secret = crypto.randomBytes(16).toString('hex');
      const sessionRes = await pool.query(
        `INSERT INTO sessions (teacher_id, title, subject_name, qr_secret, is_active)
         VALUES ($1, $2, $2, $3, TRUE)
         RETURNING session_id`,
        [req.user.id, meeting.subject_name || 'Live Class', secret]
      );
      sessionId = sessionRes.rows[0].session_id;
      await pool.query('UPDATE meetings SET session_id = $1 WHERE meeting_id = $2', [
        sessionId,
        meeting.meeting_id,
      ]);
    }

    const expiresAt = Date.now() + durationSec * 1000;
    const attendanceToken = jwt.sign(
      { sessionId, roomCode, type: 'video_attendance' },
      JWT_SECRET,
      { expiresIn: `${durationSec}s` }
    );

    io.to(roomCode).emit('attendance-popup', {
      sessionId,
      roomCode,
      subject: meeting.subject_name,
      attendanceToken,
      expiresAt,
    });

    res.json({
      message: 'Attendance popup sent to all students in class.',
      sessionId,
      expiresAt,
      durationSec,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8I. Student: Tick & Submit Attendance From Video Conference Popup
app.post('/api/meetings/:code/mark-attendance', authenticateRole('student'), async (req, res) => {
  const roomCode = req.params.code.toUpperCase();
  const { attendanceToken } = req.body;

  if (!attendanceToken) {
    return res.status(400).json({ error: 'Missing attendance popup token.' });
  }

  try {
    const decoded = jwt.verify(attendanceToken, JWT_SECRET);
    if (decoded.type !== 'video_attendance' || decoded.roomCode !== roomCode) {
      return res.status(400).json({ error: 'Invalid attendance popup link.' });
    }

    const meetingRes = await pool.query('SELECT * FROM meetings WHERE room_code = $1 AND is_active = TRUE', [
      roomCode,
    ]);
    if (meetingRes.rows.length === 0) {
      return res.status(400).json({ error: 'Video class has already ended.' });
    }

    const partRes = await pool.query(
      'SELECT status FROM meeting_participants WHERE meeting_id = $1 AND student_id = $2',
      [meetingRes.rows[0].meeting_id, req.user.id]
    );
    if (partRes.rows[0]?.status !== 'approved') {
      return res.status(403).json({ error: 'Only approved students in this class can mark attendance.' });
    }

    await pool.query(
      `INSERT INTO attendance_logs (session_id, student_id)
       VALUES ($1, $2)`,
      [decoded.sessionId, req.user.id]
    );

    io.to(roomCode).emit('attendance-ticked', {
      studentId: req.user.id,
      studentName: req.user.name,
      markedAt: new Date().toISOString(),
    });
    io.to(roomCode).emit('lobby-updated');

    res.json({ message: `Attendance marked for ${req.user.name}!`, alreadyMarked: false });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(400).json({ error: 'Attendance popup expired. Ask your teacher to resend.' });
    }
    if (err.code === '23505') {
      return res.json({ message: 'Your attendance is already marked for this class!', alreadyMarked: true });
    }
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 9. SOCKET.IO WEBRTC SIGNALING SERVER
// ==========================================
io.use((socket, next) => {
  const rawToken = socket.handshake.auth?.token;
  if (!rawToken) return next(new Error('Authentication required'));
  try {
    const decoded = jwt.verify(rawToken, JWT_SECRET);
    const role = decoded.role === 'admin' ? 'teacher' : decoded.role === 'member' ? 'student' : decoded.role;
    socket.user = { id: decoded.id, name: decoded.name || 'Participant', role };
    next();
  } catch {
    next(new Error('Invalid session token'));
  }
});

io.on('connection', (socket) => {
  socket.on('join-room', async ({ roomCode }) => {
    const code = (roomCode || '').trim().toUpperCase();
    if (!code) return;

    try {
      const meetingRes = await pool.query('SELECT * FROM meetings WHERE room_code = $1 AND is_active = TRUE', [
        code,
      ]);
      if (meetingRes.rows.length === 0) {
        return socket.emit('room-error', { error: 'This video class is no longer active.' });
      }
      const meeting = meetingRes.rows[0];

      if (socket.user.role === 'teacher') {
        if (String(meeting.teacher_id) !== String(socket.user.id)) {
          return socket.emit('room-error', { error: 'You are not the host of this class.' });
        }
      } else {
        const partRes = await pool.query(
          'SELECT status FROM meeting_participants WHERE meeting_id = $1 AND student_id = $2',
          [meeting.meeting_id, socket.user.id]
        );
        if (partRes.rows[0]?.status !== 'approved') {
          return socket.emit('room-error', { error: 'Wait for teacher approval before joining.' });
        }
      }

      const socketsInRoom = await io.in(code).fetchSockets();
      const existingPeers = socketsInRoom
        .filter((s) => s.id !== socket.id)
        .map((s) => ({
          socketId: s.id,
          user: s.user,
          handRaised: Boolean(s.handRaised),
          audioEnabled: s.audioEnabled !== false,
          videoEnabled: s.videoEnabled !== false,
          isScreenSharing: Boolean(s.isScreenSharing),
        }));

      socket.roomCode = code;
      socket.handRaised = false;
      socket.audioEnabled = true;
      socket.videoEnabled = true;
      socket.isScreenSharing = false;
      socket.join(code);

      socket.emit('existing-peers', { peers: existingPeers });
      socket.to(code).emit('peer-joined', {
        socketId: socket.id,
        user: socket.user,
      });
    } catch (err) {
      socket.emit('room-error', { error: err.message });
    }
  });

  socket.on('webrtc-offer', ({ to, offer }) => {
    io.to(to).emit('webrtc-offer', {
      from: socket.id,
      user: socket.user,
      offer,
    });
  });

  socket.on('webrtc-answer', ({ to, answer }) => {
    io.to(to).emit('webrtc-answer', {
      from: socket.id,
      answer,
    });
  });

  socket.on('webrtc-ice-candidate', ({ to, candidate }) => {
    io.to(to).emit('webrtc-ice-candidate', {
      from: socket.id,
      candidate,
    });
  });

  socket.on('chat-message', ({ text }) => {
    if (!socket.roomCode || !text?.trim()) return;
    io.to(socket.roomCode).emit('chat-message', {
      id: crypto.randomBytes(4).toString('hex'),
      senderName: socket.user.name,
      role: socket.user.role,
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  });

  socket.on('toggle-hand', ({ raised }) => {
    if (!socket.roomCode) return;
    socket.handRaised = Boolean(raised);
    socket.to(socket.roomCode).emit('peer-hand-updated', {
      socketId: socket.id,
      raised: socket.handRaised,
    });
  });

  socket.on('media-state', ({ audioEnabled, videoEnabled, isScreenSharing }) => {
    if (!socket.roomCode) return;
    socket.audioEnabled = audioEnabled;
    socket.videoEnabled = videoEnabled;
    socket.isScreenSharing = Boolean(isScreenSharing);
    socket.to(socket.roomCode).emit('peer-media-updated', {
      socketId: socket.id,
      audioEnabled,
      videoEnabled,
      isScreenSharing: Boolean(isScreenSharing),
    });
  });

  socket.on('teacher-mute-all', () => {
    if (!socket.roomCode || socket.user.role !== 'teacher') return;
    socket.to(socket.roomCode).emit('force-mute');
  });

  socket.on('disconnect', () => {
    if (socket.roomCode) {
      socket.to(socket.roomCode).emit('peer-left', { socketId: socket.id });
    }
  });
});

// JSON 404 fallback for unknown /api routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.originalUrl}` });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Backend running on http://localhost:${PORT}`));