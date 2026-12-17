import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function VideoTile({ stream, name, role, isLocal, muted, audioEnabled, videoEnabled, handRaised }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const hasVideo = stream && stream.getVideoTracks().length > 0 && videoEnabled;

  return (
    <div
      style={{
        position: 'relative',
        background: '#1f2937',
        borderRadius: 12,
        overflow: 'hidden',
        aspectRatio: '16 / 9',
        border: handRaised ? '2px solid #facc15' : '1px solid #374151',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: hasVideo ? 'block' : 'none',
          transform: isLocal ? 'scaleX(-1)' : 'none',
        }}
      />

      {!hasVideo && (
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: role === 'teacher' ? '#2563eb' : '#4b5563',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.5rem',
            fontWeight: 700,
          }}
        >
          {(name || 'U').charAt(0).toUpperCase()}
        </div>
      )}

      {handRaised && (
        <div
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            background: '#facc15',
            color: '#111827',
            padding: '3px 8px',
            borderRadius: 999,
            fontSize: '0.75rem',
            fontWeight: 700,
          }}
        >
          Hand Raised
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          bottom: 8,
          left: 8,
          right: 8,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            background: 'rgba(0,0,0,0.65)',
            color: '#fff',
            padding: '4px 10px',
            borderRadius: 6,
            fontSize: '0.8rem',
            fontWeight: 600,
          }}
        >
          {name} {isLocal ? '(You)' : ''} {role === 'teacher' ? '• Host' : ''}
        </span>
        {!audioEnabled && (
          <span
            style={{
              background: '#dc2626',
              color: '#fff',
              padding: '3px 8px',
              borderRadius: 6,
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            Muted
          </span>
        )}
      </div>
    </div>
  );
}

export default function VideoConference({ apiUrl, token, user }) {
  const isTeacher = user?.role === 'teacher';
  const socketUrl =
    apiUrl || (window.location.hostname === 'localhost' ? 'http://localhost:5000' : window.location.origin);

  const [subject, setSubject] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [activeRoom, setActiveRoom] = useState(null);
  const [studentStatus, setStudentStatus] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');

  const [localStream, setLocalStream] = useState(null);
  const [remotePeers, setRemotePeers] = useState([]);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');

  const socketRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenTrackRef = useRef(null);
  const peersRef = useRef({});
  const iceQueueRef = useRef({});

  const isInCall = Boolean(activeRoom && (isTeacher || studentStatus === 'approved'));

  const cleanupCall = () => {
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    Object.values(peersRef.current).forEach((pc) => pc.close());
    peersRef.current = {};
    iceQueueRef.current = {};
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setLocalStream(null);
    setRemotePeers([]);
    setIsScreenSharing(false);
    setHandRaised(false);
  };

  useEffect(() => {
    if (!isTeacher) return;
    fetch(`${apiUrl}/api/meetings/active`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.meeting) setActiveRoom(data.meeting);
      })
      .catch(() => {});
  }, [isTeacher, apiUrl, token]);

  const fetchParticipants = async (code) => {
    if (!isTeacher || !code) return;
    try {
      const res = await fetch(`${apiUrl}/api/meetings/${code}/participants`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setParticipants(data.participants || []);
    } catch {
      // Ignore transient hiccups
    }
  };

  useEffect(() => {
    if (!isTeacher || !activeRoom?.room_code) return;
    fetchParticipants(activeRoom.room_code);
    const interval = setInterval(() => fetchParticipants(activeRoom.room_code), 3000);
    return () => clearInterval(interval);
  }, [isTeacher, activeRoom?.room_code]);

  useEffect(() => {
    if (isTeacher || !activeRoom?.room_code) return;
    if (['rejected', 'removed', 'ended'].includes(studentStatus)) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${apiUrl}/api/meetings/${activeRoom.room_code}/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.status) {
          setStudentStatus(data.status);
          if (data.status === 'removed' || data.status === 'ended') {
            cleanupCall();
          }
        }
      } catch {
        // Ignore transient hiccups
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [isTeacher, activeRoom?.room_code, studentStatus, apiUrl, token]);

  useEffect(() => {
    if (!isInCall || !activeRoom?.room_code) return;

    let cancelled = false;

    const createPeerConnection = (remoteSocketId, remoteUser, socket) => {
      if (peersRef.current[remoteSocketId]) {
        peersRef.current[remoteSocketId].close();
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current[remoteSocketId] = pc;
      iceQueueRef.current[remoteSocketId] = [];

      const stream = localStreamRef.current;
      if (stream && stream.getTracks().length > 0) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      } else {
        pc.addTransceiver('video', { direction: 'recvonly' });
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc-ice-candidate', {
            to: remoteSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        setRemotePeers((prev) => {
          const exists = prev.find((p) => p.socketId === remoteSocketId);
          if (exists) {
            return prev.map((p) => (p.socketId === remoteSocketId ? { ...p, stream: remoteStream } : p));
          }
          return [
            ...prev,
            {
              socketId: remoteSocketId,
              user: remoteUser,
              stream: remoteStream,
              audioEnabled: true,
              videoEnabled: true,
              handRaised: false,
            },
          ];
        });
      };

      pc.onconnectionstatechange = () => {
        if (['failed', 'closed'].includes(pc.connectionState)) {
          pc.close();
          delete peersRef.current[remoteSocketId];
        }
      };

      return pc;
    };

    const flushIceQueue = async (remoteSocketId, pc) => {
      const queued = iceQueueRef.current[remoteSocketId] || [];
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidates
        }
      }
      iceQueueRef.current[remoteSocketId] = [];
    };

    const initCall = async () => {
      setMediaNotice('');
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        setAudioEnabled(true);
        setVideoEnabled(true);
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          setAudioEnabled(true);
          setVideoEnabled(false);
          setMediaNotice('Camera unavailable (or used by another tab). Joined with audio only.');
        } catch {
          stream = new MediaStream();
          setAudioEnabled(false);
          setVideoEnabled(false);
          setMediaNotice('Camera & mic unavailable. Joined in watch-only mode.');
        }
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      const socket = io(socketUrl, {
        auth: { token },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        socket.emit('join-room', { roomCode: activeRoom.room_code });
      });

      socket.on('room-error', ({ error: msg }) => {
        setError(msg || 'Could not join video room.');
      });

      socket.on('lobby-updated', () => {
        if (isTeacher) fetchParticipants(activeRoom.room_code);
      });

      socket.on('existing-peers', async ({ peers }) => {
        setRemotePeers(
          peers.map((p) => ({
            socketId: p.socketId,
            user: p.user,
            stream: null,
            audioEnabled: p.audioEnabled !== false,
            videoEnabled: p.videoEnabled !== false,
            handRaised: Boolean(p.handRaised),
          }))
        );

        for (const peer of peers) {
          const pc = createPeerConnection(peer.socketId, peer.user, socket);
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          await pc.setLocalDescription(offer);
          socket.emit('webrtc-offer', { to: peer.socketId, offer });
        }
      });

      socket.on('peer-joined', ({ socketId, user: remoteUser }) => {
        setRemotePeers((prev) => {
          if (prev.some((p) => p.socketId === socketId)) return prev;
          return [
            ...prev,
            {
              socketId,
              user: remoteUser,
              stream: null,
              audioEnabled: true,
              videoEnabled: true,
              handRaised: false,
            },
          ];
        });
      });

      socket.on('webrtc-offer', async ({ from, user: remoteUser, offer }) => {
        const pc = createPeerConnection(from, remoteUser, socket);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushIceQueue(from, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc-answer', { to: from, answer });
      });

      socket.on('webrtc-answer', async ({ from, answer }) => {
        const pc = peersRef.current[from];
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await flushIceQueue(from, pc);
      });

      socket.on('webrtc-ice-candidate', async ({ from, candidate }) => {
        const pc = peersRef.current[from];
        if (!pc || !pc.remoteDescription) {
          if (!iceQueueRef.current[from]) iceQueueRef.current[from] = [];
          iceQueueRef.current[from].push(candidate);
          return;
        }
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale ICE candidate
        }
      });

      socket.on('peer-left', ({ socketId }) => {
        if (peersRef.current[socketId]) {
          peersRef.current[socketId].close();
          delete peersRef.current[socketId];
        }
        setRemotePeers((prev) => prev.filter((p) => p.socketId !== socketId));
      });

      socket.on('chat-message', (msg) => {
        setChatMessages((prev) => [...prev, msg]);
      });

      socket.on('peer-hand-updated', ({ socketId, raised }) => {
        setRemotePeers((prev) =>
          prev.map((p) => (p.socketId === socketId ? { ...p, handRaised: raised } : p))
        );
      });

      socket.on('peer-media-updated', ({ socketId, audioEnabled: a, videoEnabled: v }) => {
        setRemotePeers((prev) =>
          prev.map((p) => (p.socketId === socketId ? { ...p, audioEnabled: a, videoEnabled: v } : p))
        );
      });

      socket.on('force-mute', () => {
        const audioTrack = localStreamRef.current?.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = false;
        setAudioEnabled(false);
        socket.emit('media-state', { audioEnabled: false, videoEnabled });
      });

      socket.on('kicked', () => {
        setStudentStatus('removed');
        cleanupCall();
      });

      socket.on('meeting-ended', () => {
        if (!isTeacher) setStudentStatus('ended');
        else setActiveRoom(null);
        cleanupCall();
      });
    };

    initCall();

    return () => {
      cancelled = true;
      cleanupCall();
    };
  }, [isInCall, activeRoom?.room_code]);

  const toggleMic = () => {
    const audioTrack = localStreamRef.current?.getAudioTracks()[0];
    if (!audioTrack) return;
    const next = !audioEnabled;
    audioTrack.enabled = next;
    setAudioEnabled(next);
    socketRef.current?.emit('media-state', { audioEnabled: next, videoEnabled });
  };

  const toggleCamera = () => {
    const videoTrack = localStreamRef.current?.getVideoTracks()[0];
    if (!videoTrack) return;
    const next = !videoEnabled;
    videoTrack.enabled = next;
    setVideoEnabled(next);
    socketRef.current?.emit('media-state', { audioEnabled, videoEnabled: next });
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenTrackRef.current) {
        screenTrackRef.current.stop();
        screenTrackRef.current = null;
      }
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      Object.values(peersRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && camTrack) sender.replaceTrack(camTrack);
      });
      setIsScreenSharing(false);
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      screenTrackRef.current = screenTrack;

      Object.values(peersRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) sender.replaceTrack(screenTrack);
      });

      screenTrack.onended = () => {
        const camTrack = localStreamRef.current?.getVideoTracks()[0];
        Object.values(peersRef.current).forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender && camTrack) sender.replaceTrack(camTrack);
        });
        screenTrackRef.current = null;
        setIsScreenSharing(false);
      };

      setIsScreenSharing(true);
    } catch {
      // User cancelled screen picker
    }
  };

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    socketRef.current?.emit('toggle-hand', { raised: next });
  };

  const muteAllStudents = () => {
    socketRef.current?.emit('teacher-mute-all');
  };

  const sendChat = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    socketRef.current?.emit('chat-message', { text: chatInput });
    setChatInput('');
  };

  const startClass = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/api/meetings/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subject: subject.trim() || 'Live Class' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start video class');
      setActiveRoom(data.meeting);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const manageStudent = async (studentId, action) => {
    try {
      await fetch(`${apiUrl}/api/meetings/${activeRoom.room_code}/manage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ studentId, action }),
      });
      setParticipants((prev) =>
        prev.map((p) => (p.user_id === studentId ? { ...p, status: action } : p))
      );
    } catch (err) {
      setError(err.message);
    }
  };

  const endClass = async () => {
    if (!activeRoom) return;
    await fetch(`${apiUrl}/api/meetings/${activeRoom.room_code}/end`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    cleanupCall();
    setActiveRoom(null);
    setParticipants([]);
    setChatMessages([]);
  };

  const copyRoomKey = () => {
    if (!activeRoom?.room_code) return;
    navigator.clipboard?.writeText(activeRoom.room_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const requestJoin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/api/meetings/request-join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ roomCode: roomCodeInput.trim().toUpperCase() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not join class');
      setActiveRoom({ room_code: data.roomCode, subject_name: data.subject });
      setStudentStatus(data.status);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const leaveCallStudent = () => {
    cleanupCall();
    setActiveRoom(null);
    setStudentStatus(null);
    setRoomCodeInput('');
    setChatMessages([]);
    setError('');
  };

  const pendingList = participants.filter((p) => p.status === 'pending');
  const approvedList = participants.filter((p) => p.status === 'approved');

  return (
    <div style={{ padding: 20, background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb' }}>
      <h3 style={{ marginTop: 0, color: '#111827' }}>
        {isTeacher ? 'Live Video Class (Custom WebRTC)' : 'Join Live Video Class'}
      </h3>

      {error && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 8, marginBottom: 14 }}>
          {error}
        </div>
      )}

      {isTeacher && !activeRoom && (
        <form onSubmit={startClass} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            placeholder="Enter Subject Name (e.g. DBMS, Operating Systems)"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            style={{ flex: '1 1 260px', padding: '10px 14px', borderRadius: 8, border: '1px solid #d1d5db' }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '10px 18px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {loading ? 'Starting...' : 'Start Video Class & Generate Unique Key'}
          </button>
        </form>
      )}

      {!isTeacher && !activeRoom && (
        <form onSubmit={requestJoin} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            placeholder="Enter Unique Class Key (e.g. CLS-D4A81D)"
            value={roomCodeInput}
            onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
            required
            style={{ flex: '1 1 240px', padding: '10px 14px', borderRadius: 8, border: '1px solid #d1d5db', textTransform: 'uppercase' }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '10px 18px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {loading ? 'Sending...' : 'Request to Join'}
          </button>
        </form>
      )}

      {!isTeacher && activeRoom && studentStatus === 'pending' && (
        <div style={{ padding: 16, background: '#fefce8', border: '1px solid #fde047', borderRadius: 10 }}>
          <p style={{ margin: '0 0 8px' }}>
            Waiting for teacher to accept your request for <strong>{activeRoom.subject_name}</strong> ({activeRoom.room_code})...
          </p>
          <button type="button" onClick={leaveCallStudent} style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      )}

      {!isTeacher && activeRoom && ['rejected', 'removed', 'ended'].includes(studentStatus) && (
        <div style={{ padding: 16, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10 }}>
          <p style={{ margin: '0 0 10px', color: '#991b1b', fontWeight: 600 }}>
            {studentStatus === 'rejected' && 'Your join request was rejected by the teacher.'}
            {studentStatus === 'removed' && 'You were removed from the class by the teacher.'}
            {studentStatus === 'ended' && 'This video class has ended.'}
          </p>
          <button type="button" onClick={leaveCallStudent} style={{ padding: '7px 14px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
            Enter Another Class Key
          </button>
        </div>
      )}

      {isInCall && (
        <div>
          {isTeacher && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                padding: '12px 16px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 10,
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, color: '#1e3a8a' }}>
                  {activeRoom.subject_name} — Unique Key:
                </span>
                <code
                  style={{
                    fontSize: '1.15rem',
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    background: '#fff',
                    color: '#1d4ed8',
                    padding: '4px 12px',
                    borderRadius: 6,
                    border: '1px solid #93c5fd',
                  }}
                >
                  {activeRoom.room_code}
                </code>
                <button
                  type="button"
                  onClick={copyRoomKey}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    border: '1px solid #2563eb',
                    background: copied ? '#16a34a' : '#fff',
                    color: copied ? '#fff' : '#2563eb',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {copied ? 'Copied!' : 'Copy Key'}
                </button>
              </div>

              <button
                type="button"
                onClick={endClass}
                style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
              >
                End Class for All
              </button>
            </div>
          )}

          {isTeacher && (
            <div style={{ marginBottom: 14, padding: 14, border: '1px solid #e5e7eb', borderRadius: 10 }}>
              <div style={{ fontWeight: 700, marginBottom: 8, color: '#111827' }}>
                Admin Lobby — Waiting ({pendingList.length}) • Approved ({approvedList.length}/60)
              </div>

              {pendingList.length === 0 && approvedList.length === 0 && (
                <p style={{ margin: 0, color: '#6b7280', fontSize: '0.88rem' }}>
                  Share key <strong>{activeRoom.room_code}</strong> with students. Join requests will appear here.
                </p>
              )}

              {pendingList.map((p) => (
                <div
                  key={p.user_id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    background: '#fefce8',
                    border: '1px solid #fde047',
                    borderRadius: 8,
                    marginBottom: 6,
                  }}
                >
                  <span>
                    <strong>{p.full_name}</strong> ({p.roll_number || 'N/A'}) wants to join
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => manageStudent(p.user_id, 'approved')}
                      style={{ padding: '5px 12px', borderRadius: 6, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => manageStudent(p.user_id, 'rejected')}
                      style={{ padding: '5px 12px', borderRadius: 6, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}

              {approvedList.map((p) => (
                <div
                  key={p.user_id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: 8,
                    marginBottom: 6,
                  }}
                >
                  <span>
                    <strong>{p.full_name}</strong> ({p.roll_number || 'N/A'}) — Approved
                  </span>
                  <button
                    type="button"
                    onClick={() => manageStudent(p.user_id, 'removed')}
                    style={{ padding: '5px 12px', borderRadius: 6, border: 'none', background: '#ea580c', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          {mediaNotice && (
            <div style={{ background: '#eff6ff', color: '#1e40af', padding: '8px 12px', borderRadius: 8, marginBottom: 12, fontSize: '0.85rem' }}>
              {mediaNotice}
            </div>
          )}

          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <div
              style={{
                flex: '1 1 600px',
                background: '#111827',
                borderRadius: 14,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: 460,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    remotePeers.length === 0 ? '1fr' : 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <VideoTile
                  stream={localStream}
                  name={user?.full_name || (isTeacher ? 'Teacher' : 'Student')}
                  role={user?.role}
                  isLocal={true}
                  muted={true}
                  audioEnabled={audioEnabled}
                  videoEnabled={videoEnabled || isScreenSharing}
                  handRaised={handRaised}
                />

                {remotePeers.map((peer) => (
                  <VideoTile
                    key={peer.socketId}
                    stream={peer.stream}
                    name={peer.user?.name || 'Participant'}
                    role={peer.user?.role}
                    isLocal={false}
                    muted={false}
                    audioEnabled={peer.audioEnabled}
                    videoEnabled={peer.videoEnabled}
                    handRaised={peer.handRaised}
                  />
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  paddingTop: 12,
                  borderTop: '1px solid #374151',
                }}
              >
                <button
                  type="button"
                  onClick={toggleMic}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: audioEnabled ? '#374151' : '#dc2626',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {audioEnabled ? 'Mute Mic' : 'Unmute Mic'}
                </button>

                <button
                  type="button"
                  onClick={toggleCamera}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: videoEnabled ? '#374151' : '#dc2626',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {videoEnabled ? 'Stop Video' : 'Start Video'}
                </button>

                <button
                  type="button"
                  onClick={toggleScreenShare}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: isScreenSharing ? '#16a34a' : '#374151',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {isScreenSharing ? 'Stop Share' : 'Share Screen'}
                </button>

                <button
                  type="button"
                  onClick={toggleHand}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: handRaised ? '#eab308' : '#374151',
                    color: handRaised ? '#111827' : '#fff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {handRaised ? 'Lower Hand' : 'Raise Hand'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowChat((prev) => !prev)}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: showChat ? '#2563eb' : '#374151',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Chat ({chatMessages.length})
                </button>

                {isTeacher ? (
                  <button
                    type="button"
                    onClick={muteAllStudents}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#ea580c',
                      color: '#fff',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Mute All
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={leaveCallStudent}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#dc2626',
                      color: '#fff',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Leave Class
                  </button>
                )}
              </div>
            </div>

            {showChat && (
              <div
                style={{
                  flex: '0 0 280px',
                  border: '1px solid #e5e7eb',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  height: 460,
                  background: '#f9fafb',
                }}
              >
                <strong style={{ marginBottom: 8, color: '#111827' }}>Class Chat</strong>
                <div style={{ flex: 1, overflowY: 'auto', marginBottom: 8 }}>
                  {chatMessages.length === 0 ? (
                    <p style={{ color: '#6b7280', fontSize: '0.85rem' }}>No messages yet.</p>
                  ) : (
                    chatMessages.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          background: '#fff',
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: '1px solid #e5e7eb',
                          marginBottom: 6,
                          fontSize: '0.85rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#4b5563' }}>
                          <strong>
                            {m.senderName} {m.role === 'teacher' ? '(Host)' : ''}
                          </strong>
                          <span>{m.timestamp}</span>
                        </div>
                        <div style={{ color: '#111827', marginTop: 2 }}>{m.text}</div>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={sendChat} style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type message..."
                    style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontSize: '0.85rem' }}
                  />
                  <button
                    type="submit"
                    style={{ padding: '7px 12px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}