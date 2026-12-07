CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
    user_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) CHECK (role IN ('admin', 'member')) NOT NULL,
    registered_device_id VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
    session_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_by UUID REFERENCES users(user_id) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    qr_secret VARCHAR(255) NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    radius_meters INT DEFAULT 100,
    starts_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS attendance_logs (
    log_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID REFERENCES sessions(session_id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(user_id) ON DELETE CASCADE,
    scanned_at TIMESTAMPTZ DEFAULT NOW(),
    scan_lat DOUBLE PRECISION,
    scan_lng DOUBLE PRECISION,
    status VARCHAR(20) CHECK (status IN ('present', 'late')) NOT NULL,
    UNIQUE (session_id, user_id)
);

-- Demo seed data matching your React App.jsx demoSessionId
INSERT INTO users (user_id, full_name, email, password_hash, role)
VALUES ('22222222-2222-2222-2222-222222222222', 'Demo Student', 'student@test.com', 'hashed_pw', 'member')
ON CONFLICT DO NOTHING;

INSERT INTO sessions (session_id, created_by, title, qr_secret, latitude, longitude, radius_meters, starts_at, expires_at, is_active)
VALUES (
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    'CS101 Morning Lecture',
    'session_hmac_secret_123',
    NULL, -- Set to NULL to bypass GPS check during indoor desk testing, or enter your real lat/lng
    NULL,
    100,
    NOW() - INTERVAL '10 minutes',
    NOW() + INTERVAL '2 hours',
    TRUE
) ON CONFLICT DO NOTHING;