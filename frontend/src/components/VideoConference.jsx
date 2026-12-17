import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function VideoTile({
  stream,
  name,
  role,
  isLocal,
  muted,
  audioEnabled,
  videoEnabled,
  isScreenSharing,
  handRaised,
  canRemove,
  onRemove,
  compact,
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream || null;
    }
  }, [stream]);

  const hasVideo = Boolean(stream && stream.getVideoTracks().length > 0 && (videoEnabled || isScreenSharing));

  return (
    <div
      style={{
        position: 'relative',
        background: '#1e293b',
        borderRadius: compact ? 10 : 14,
        overflow: 'hidden',
        width: '100%',
        height: '100%',
        minHeight: compact ? 160 : 210,
        border: handRaised ? '2px solid #facc15' : isScreenSharing ? '2px solid #22c55e' : '1px solid #334155',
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
          objectFit: isScreenSharing ? 'contain' : 'cover',
          background: '#020617',
          display: hasVideo ? 'block' : 'none',
          transform: isLocal && !isScreenSharing ? 'scaleX(-1)' : 'none',
        }}
      />

      {!hasVideo && (
        <div
          style={{
            width: compact ? 52 : 72,
            height: compact ? 52 : 72,
            borderRadius: '50%',
            background: role === 'teacher' ? '#2563eb' : '#475569',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: compact ? '1.3rem' : '1.75rem',
            fontWeight: 800,
          }}
        >
          {(name || 'U').charAt(0).toUpperCase()}
        </div>
      )}

      {/* Teacher Admin: Remove Student Directly From Tile */}
      {canRemove && !compact && (
        <button
          type="button"
          onClick={onRemove}
          title="Remove student from class"
          style={{
            position: 'absolute',
            top: 10,
            left: 10,
            background: 'rgba(220, 38, 38, 0.92)',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '5px 10px',
            fontSize: '0.75rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Remove
        </button>
      )}

      {/* Badges (Screen Sharing / Hand Raised) */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          display: 'flex',
          gap: 6,
        }}
      >
        {isScreenSharing && (
          <span
            style={{
              background: '#16a34a',
              color: '#fff',
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            Sharing Screen
          </span>
        )}
        {handRaised && (
          <span
            style={{
              background: '#facc15',
              color: '#111827',
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            ✋ Hand Raised
          </span>
        )}
      </div>

      {/* Bottom Name & Mic Label */}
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
            background: 'rgba(2, 6, 23, 0.72)',
            color: '#fff',
            padding: '4px 10px',
            borderRadius: 8,
            fontSize: compact ? '0.74rem' : '0.82rem',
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
              fontSize: '0.7rem',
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
  const [studentStatus, setStudentStatus] = useState(null); // pending | approved | rejected | removed | ended
  const [participants, setParticipants] = useState([]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');

  // Fullscreen vs Floating Popup Minimize Mode
  const [isMinimized, setIsMinimized] = useState(false);
  const [sidePanel, setSidePanel] = useState(null); // null | 'lobby' | 'chat'

  // WebRTC Media State
  const [localStream, setLocalStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [remotePeers, setRemotePeers] = useState([]);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');

  // Live Attendance Popup State
  const [attendancePopup, setAttendancePopup] = useState(null); // { attendanceToken, subject, expiresAt }
  const [attendanceSecondsLeft, setAttendanceSecondsLeft] = useState(0);
  const [attendanceChecked, setAttendanceChecked] = useState(false);
  const [attendanceSubmitting, setAttendanceSubmitting] = useState(false);
  const [attendanceResult, setAttendanceResult] = useState('');
  const [teacherAttendanceToast, setTeacherAttendanceToast] = useState('');
  const [sendingAttendance, setSendingAttendance] = useState(false);

  const socketRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const screenTrackRef = useRef(null);
  const peersRef = useRef({});
  const iceQueueRef = useRef({});
  const audioEnabledRef = useRef(true);
  const videoEnabledRef = useRef(true);

  const isInCall = Boolean(activeRoom && (isTeacher || studentStatus === 'approved'));

  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
  }, [audioEnabled]);

  useEffect(() => {
    videoEnabledRef.current = videoEnabled;
  }, [videoEnabled]);

  // Open full screen automatically whenever call starts
  useEffect(() => {
    if (isInCall) {
      setIsMinimized(false);
    }
  }, [isInCall]);

  // Lock page scroll while in full-screen call
  useEffect(() => {
    if (isInCall && !isMinimized) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [isInCall, isMinimized]);

  // Countdown timer for Student Attendance Popup
  useEffect(() => {
    if (!attendancePopup?.expiresAt) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((attendancePopup.expiresAt - Date.now()) / 1000));
      setAttendanceSecondsLeft(left);
      if (left <= 0) {
        setAttendancePopup(null);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [attendancePopup]);

  const cleanupCall = () => {
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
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
    setScreenStream(null);
    setRemotePeers([]);
    setIsScreenSharing(false);
    setHandRaised(false);
    setSidePanel(null);
    setIsMinimized(false);
    setAttendancePopup(null);
  };

  // Teacher: Auto-resume active meeting if already running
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
      // Ignore transient network errors
    }
  };

  useEffect(() => {
    if (!isTeacher || !activeRoom?.room_code) return;
    fetchParticipants(activeRoom.room_code);
    const interval = setInterval(() => fetchParticipants(activeRoom.room_code), 3000);
    return () => clearInterval(interval);
  }, [isTeacher, activeRoom?.room_code]);

  // Student: Poll approval status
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
        // Ignore transient network errors
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [isTeacher, activeRoom?.room_code, studentStatus, apiUrl, token]);

  // Helper: Attach current outgoing tracks (supports active screen share for late joiners)
  const attachCurrentTracks = (pc) => {
    const camStream = localStreamRef.current;
    const activeScreenTrack = screenTrackRef.current;
    const activeScreenStream = screenStreamRef.current;

    const audioTrack = camStream?.getAudioTracks()[0] || null;
    const videoTrack = activeScreenTrack || camStream?.getVideoTracks()[0] || null;

    if (audioTrack) {
      pc.addTrack(audioTrack, camStream);
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    if (videoTrack) {
      pc.addTrack(videoTrack, activeScreenTrack ? activeScreenStream : camStream);
    } else {
      pc.addTransceiver('video', { direction: 'recvonly' });
    }
  };

  // Connect WebRTC + Socket.IO once in call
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

      attachCurrentTracks(pc);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc-ice-candidate', {
            to: remoteSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const incomingStream = event.streams[0] || new MediaStream([event.track]);
        setRemotePeers((prev) => {
          const exists = prev.find((p) => p.socketId === remoteSocketId);
          if (exists) {
            return prev.map((p) => (p.socketId === remoteSocketId ? { ...p, stream: incomingStream } : p));
          }
          return [
            ...prev,
            {
              socketId: remoteSocketId,
              user: remoteUser,
              stream: incomingStream,
              audioEnabled: true,
              videoEnabled: true,
              isScreenSharing: false,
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
          // Ignore stale ICE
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
            isScreenSharing: Boolean(p.isScreenSharing),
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
              isScreenSharing: false,
              handRaised: false,
            },
          ];
        });
      });

      socket.on('webrtc-offer', async ({ from, user: remoteUser, offer }) => {
        let pc = peersRef.current[from];
        if (!pc || ['closed', 'failed'].includes(pc.connectionState)) {
          pc = createPeerConnection(from, remoteUser, socket);
        }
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
          // Ignore stale ICE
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

      socket.on('peer-media-updated', ({ socketId, audioEnabled: a, videoEnabled: v, isScreenSharing: ss }) => {
        setRemotePeers((prev) =>
          prev.map((p) =>
            p.socketId === socketId
              ? { ...p, audioEnabled: a, videoEnabled: v, isScreenSharing: Boolean(ss) }
              : p
          )
        );
      });

      socket.on('force-mute', () => {
        const audioTrack = localStreamRef.current?.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = false;
        setAudioEnabled(false);
        socket.emit('media-state', {
          audioEnabled: false,
          videoEnabled: videoEnabledRef.current,
          isScreenSharing: Boolean(screenTrackRef.current),
        });
      });

      // Student receives live Attendance Check Popup from Teacher
      socket.on('attendance-popup', (payload) => {
        if (!isTeacher) {
          setAttendancePopup(payload);
          setAttendanceChecked(false);
          setAttendanceResult('');
        }
      });

      // Teacher sees live confirmation when a student ticks attendance
      socket.on('attendance-ticked', ({ studentName }) => {
        if (isTeacher) {
          setTeacherAttendanceToast(`✓ ${studentName} marked attendance!`);
          fetchParticipants(activeRoom.room_code);
          setTimeout(() => setTeacherAttendanceToast(''), 4000);
        }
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

  // Swap outgoing video track on all peer connections (renegotiates if peer had no video sender)
  const swapVideoTrackForAllPeers = async (newTrack, newStream) => {
    const socket = socketRef.current;
    for (const [remoteSocketId, pc] of Object.entries(peersRef.current)) {
      try {
        const videoTransceiver = pc
          .getTransceivers()
          .find((t) => t.sender?.track?.kind === 'video' || t.receiver?.track?.kind === 'video');

        if (videoTransceiver) {
          const needsRenegotiation =
            Boolean(newTrack) &&
            (videoTransceiver.direction === 'recvonly' || videoTransceiver.direction === 'inactive');

          if (needsRenegotiation) {
            videoTransceiver.direction = 'sendrecv';
          }
          await videoTransceiver.sender.replaceTrack(newTrack || null);

          if (needsRenegotiation && socket) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('webrtc-offer', { to: remoteSocketId, offer });
          }
        } else if (newTrack) {
          pc.addTrack(newTrack, newStream);
          if (socket) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('webrtc-offer', { to: remoteSocketId, offer });
          }
        }
      } catch (err) {
        console.error('Track swap error:', err);
      }
    }
  };

  const stopScreenShare = async () => {
    if (screenTrackRef.current) {
      screenTrackRef.current.onended = null;
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setIsScreenSharing(false);

    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    await swapVideoTrackForAllPeers(camTrack, localStreamRef.current);

    socketRef.current?.emit('media-state', {
      audioEnabled: audioEnabledRef.current,
      videoEnabled: Boolean(camTrack && videoEnabledRef.current),
      isScreenSharing: false,
    });
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setMediaNotice('Screen sharing is only supported on laptop/desktop browsers (Chrome, Edge, Firefox).');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' },
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      screenTrackRef.current = screenTrack;
      setScreenStream(displayStream);
      setIsScreenSharing(true);
      setMediaNotice('');

      await swapVideoTrackForAllPeers(screenTrack, displayStream);

      socketRef.current?.emit('media-state', {
        audioEnabled: audioEnabledRef.current,
        videoEnabled: true,
        isScreenSharing: true,
      });

      screenTrack.onended = () => {
        stopScreenShare();
      };
    } catch (err) {
      if (err?.name !== 'NotAllowedError') {
        setMediaNotice(`Could not share screen: ${err.message}`);
      }
    }
  };

  const toggleMic = () => {
    const audioTrack = localStreamRef.current?.getAudioTracks()[0];
    if (!audioTrack) {
      setMediaNotice('No microphone detected on this device.');
      return;
    }
    const next = !audioEnabled;
    audioTrack.enabled = next;
    setAudioEnabled(next);
    socketRef.current?.emit('media-state', {
      audioEnabled: next,
      videoEnabled,
      isScreenSharing,
    });
  };

  const toggleCamera = () => {
    const videoTrack = localStreamRef.current?.getVideoTracks()[0];
    if (!videoTrack) {
      setMediaNotice('No webcam available (or it is in use by another tab).');
      return;
    }
    const next = !videoEnabled;
    videoTrack.enabled = next;
    setVideoEnabled(next);
    socketRef.current?.emit('media-state', {
      audioEnabled,
      videoEnabled: next,
      isScreenSharing,
    });
  };

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    socketRef.current?.emit('toggle-hand', { raised: next });
  };

  const muteAllStudents = () => {
    socketRef.current?.emit('teacher-mute-all');
    setTeacherAttendanceToast('Muted all students.');
    setTimeout(() => setTeacherAttendanceToast(''), 2500);
  };

  const sendAttendancePopup = async () => {
    if (!activeRoom?.room_code) return;
    setSendingAttendance(true);
    try {
      const res = await fetch(`${apiUrl}/api/meetings/${activeRoom.room_code}/attendance-popup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ durationSeconds: 90 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send attendance popup');
      setTeacherAttendanceToast('Attendance popup sent to all students (valid 90s)!');
      setTimeout(() => setTeacherAttendanceToast(''), 4500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingAttendance(false);
    }
  };

  const submitStudentAttendance = async (e) => {
    e.preventDefault();
    if (!attendanceChecked || !attendancePopup?.attendanceToken) return;
    setAttendanceSubmitting(true);
    try {
      const res = await fetch(`${apiUrl}/api/meetings/${activeRoom.room_code}/mark-attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ attendanceToken: attendancePopup.attendanceToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark attendance');
      setAttendanceResult(data.message || 'Attendance marked!');
      setTimeout(() => {
        setAttendancePopup(null);
        setAttendanceResult('');
      }, 1800);
    } catch (err) {
      setAttendanceResult(`Error: ${err.message}`);
    } finally {
      setAttendanceSubmitting(false);
    }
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
    if (!studentId || !activeRoom?.room_code) return;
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
  const attendanceMarkedCount = approvedList.filter((p) => p.attendance_marked).length;
  const localDisplayStream = isScreenSharing && screenStream ? screenStream : localStream;

  // Choose primary video stream to preview inside minimized floating popup
  const primaryRemote =
    remotePeers.find((p) => p.isScreenSharing) ||
    remotePeers.find((p) => p.user?.role === 'teacher') ||
    remotePeers[0];

  return (
    <div style={{ padding: 20, background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb' }}>
      <h3 style={{ marginTop: 0, color: '#111827' }}>
        {isTeacher ? 'Live Video Class' : 'Join Live Video Class'}
      </h3>

      {error && (
        <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 8, marginBottom: 14 }}>
          {error}
        </div>
      )}

      {/* TEACHER: START CLASS FORM */}
      {isTeacher && !activeRoom && (
        <form onSubmit={startClass} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            placeholder="Enter Subject Name (e.g. DBMS, Operating Systems)"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            style={{ flex: '1 1 260px', padding: '11px 14px', borderRadius: 8, border: '1px solid #d1d5db' }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '11px 18px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {loading ? 'Starting...' : 'Start Video Class & Generate Key'}
          </button>
        </form>
      )}

      {/* STUDENT: ENTER UNIQUE KEY FORM */}
      {!isTeacher && !activeRoom && (
        <form onSubmit={requestJoin} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            placeholder="Enter Unique Class Key (e.g. CLS-D4A81D)"
            value={roomCodeInput}
            onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
            required
            style={{
              flex: '1 1 240px',
              padding: '11px 14px',
              borderRadius: 8,
              border: '1px solid #d1d5db',
              textTransform: 'uppercase',
            }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '11px 18px',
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

      {/* STUDENT: WAITING ROOM / REJECTED / REMOVED / ENDED */}
      {!isTeacher && activeRoom && studentStatus === 'pending' && (
        <div style={{ padding: 16, background: '#fefce8', border: '1px solid #fde047', borderRadius: 10 }}>
          <p style={{ margin: '0 0 8px' }}>
            Waiting for teacher to accept your request for <strong>{activeRoom.subject_name}</strong> ({activeRoom.room_code})...
          </p>
          <button
            type="button"
            onClick={leaveCallStudent}
            style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}
          >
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
          <button
            type="button"
            onClick={leaveCallStudent}
            style={{ padding: '7px 14px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
          >
            Enter Another Class Key
          </button>
        </div>
      )}

      {/* IN-PAGE STATUS CARD WHEN MINIMIZED TO FLOATING POPUP */}
      {isInCall && isMinimized && (
        <div
          style={{
            padding: 16,
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, color: '#1e3a8a' }}>
              Live Class Running in Minimized Popup — {activeRoom.subject_name}
            </div>
            <div style={{ fontSize: '0.85rem', color: '#3b82f6', marginTop: 2 }}>
              Key: <strong>{activeRoom.room_code}</strong> • {remotePeers.length + 1} connected
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            style={{
              padding: '9px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ⤢ Return to Full Screen
          </button>
        </div>
      )}

      {/* =====================================================================
          FULL-SCREEN VIDEO CONFERENCE OVERLAY (COVERS ENTIRE SCREEN)
         ===================================================================== */}
      {isInCall && !isMinimized && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: '#0f172a',
            color: '#fff',
            display: 'flex',
            flexDirection: 'column',
            width: '100vw',
            height: '100vh',
          }}
        >
          {/* TOP BAR */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              padding: '12px 18px',
              background: '#111827',
              borderBottom: '1px solid #1f2937',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: '#ef4444',
                  display: 'inline-block',
                }}
              />
              <strong style={{ fontSize: '1rem' }}>{activeRoom.subject_name}</strong>

              <code
                style={{
                  background: '#1e3a8a',
                  color: '#dbeafe',
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  fontSize: '0.88rem',
                }}
              >
                {activeRoom.room_code}
              </code>

              {isTeacher && (
                <button
                  type="button"
                  onClick={copyRoomKey}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    border: '1px solid #3b82f6',
                    background: copied ? '#16a34a' : 'transparent',
                    color: '#fff',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {copied ? 'Copied!' : 'Copy Key'}
                </button>
              )}

              <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                • {remotePeers.length + 1} in call
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => setIsMinimized(true)}
                style={{
                  padding: '7px 12px',
                  borderRadius: 8,
                  border: '1px solid #475569',
                  background: '#1e293b',
                  color: '#fff',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                🗕 Minimize Popup
              </button>

              {isTeacher ? (
                <button
                  type="button"
                  onClick={endClass}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#dc2626',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  End Class
                </button>
              ) : (
                <button
                  type="button"
                  onClick={leaveCallStudent}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#dc2626',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  Leave
                </button>
              )}
            </div>
          </div>

          {/* NOTICES / TOASTS */}
          {(mediaNotice || teacherAttendanceToast) && (
            <div
              style={{
                padding: '8px 18px',
                background: teacherAttendanceToast ? '#14532d' : '#1e3a8a',
                color: '#fff',
                fontSize: '0.86rem',
                fontWeight: 600,
                textAlign: 'center',
              }}
            >
              {teacherAttendanceToast || mediaNotice}
            </div>
          )}

          {/* MAIN FULL-HEIGHT STAGE + OPTIONAL SIDE DRAWER */}
          <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>
            {/* Video Grid */}
            <div
              style={{
                flex: 1,
                padding: 16,
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns:
                  remotePeers.length === 0
                    ? '1fr'
                    : remotePeers.length === 1
                    ? 'repeat(auto-fit, minmax(320px, 1fr))'
                    : 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: 14,
                alignContent: remotePeers.length === 0 ? 'stretch' : 'center',
              }}
            >
              <VideoTile
                stream={localDisplayStream}
                name={user?.full_name || (isTeacher ? 'Teacher' : 'Student')}
                role={user?.role}
                isLocal={true}
                muted={true}
                audioEnabled={audioEnabled}
                videoEnabled={videoEnabled}
                isScreenSharing={isScreenSharing}
                handRaised={handRaised}
                canRemove={false}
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
                  isScreenSharing={peer.isScreenSharing}
                  handRaised={peer.handRaised}
                  canRemove={isTeacher && peer.user?.role !== 'teacher'}
                  onRemove={() => manageStudent(peer.user?.id, 'removed')}
                />
              ))}
            </div>

            {/* TEACHER ADMIN LOBBY & ATTENDANCE DRAWER */}
            {isTeacher && sidePanel === 'lobby' && (
              <div
                style={{
                  width: 320,
                  maxWidth: '88vw',
                  background: '#111827',
                  borderLeft: '1px solid #1f2937',
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  overflowY: 'auto',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <strong>Admin Controls ({approvedList.length}/60)</strong>
                  <button
                    type="button"
                    onClick={() => setSidePanel(null)}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '1.1rem', cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                </div>

                <div
                  style={{
                    background: '#1e293b',
                    padding: '10px 12px',
                    borderRadius: 10,
                    marginBottom: 14,
                    fontSize: '0.84rem',
                  }}
                >
                  <div>
                    Waiting Requests: <strong>{pendingList.length}</strong>
                  </div>
                  <div style={{ color: '#4ade80', marginTop: 4 }}>
                    Attendance Ticked: <strong>{attendanceMarkedCount} / {approvedList.length}</strong>
                  </div>
                </div>

                {pendingList.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#facc15', marginBottom: 8 }}>
                      WAITING TO JOIN ({pendingList.length})
                    </div>
                    {pendingList.map((p) => (
                      <div
                        key={p.user_id}
                        style={{
                          background: '#1e293b',
                          border: '1px solid #ca8a04',
                          borderRadius: 10,
                          padding: 10,
                          marginBottom: 8,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{p.full_name}</div>
                        <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginBottom: 8 }}>
                          Roll: {p.roll_number || 'N/A'}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => manageStudent(p.user_id, 'approved')}
                            style={{ flex: 1, padding: '6px', borderRadius: 6, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => manageStudent(p.user_id, 'rejected')}
                            style={{ flex: 1, padding: '6px', borderRadius: 6, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94a3b8', marginBottom: 8 }}>
                    APPROVED STUDENTS ({approvedList.length})
                  </div>
                  {approvedList.length === 0 ? (
                    <p style={{ color: '#64748b', fontSize: '0.84rem' }}>No students approved yet.</p>
                  ) : (
                    approvedList.map((p) => (
                      <div
                        key={p.user_id}
                        style={{
                          background: '#1e293b',
                          borderRadius: 10,
                          padding: 10,
                          marginBottom: 8,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{p.full_name}</div>
                          <div style={{ fontSize: '0.74rem', color: p.attendance_marked ? '#4ade80' : '#94a3b8' }}>
                            {p.roll_number || 'N/A'} • {p.attendance_marked ? '✓ Present' : 'Not ticked yet'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => manageStudent(p.user_id, 'removed')}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 6,
                            border: 'none',
                            background: '#dc2626',
                            color: '#fff',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* LIVE CHAT DRAWER */}
            {sidePanel === 'chat' && (
              <div
                style={{
                  width: 310,
                  maxWidth: '88vw',
                  background: '#111827',
                  borderLeft: '1px solid #1f2937',
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong>Class Chat</strong>
                  <button
                    type="button"
                    onClick={() => setSidePanel(null)}
                    style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '1.1rem', cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                </div>

                <div style={{ flex: 1, overflowY: 'auto', marginBottom: 10 }}>
                  {chatMessages.length === 0 ? (
                    <p style={{ color: '#64748b', fontSize: '0.85rem' }}>No messages yet.</p>
                  ) : (
                    chatMessages.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          background: '#1e293b',
                          padding: '8px 10px',
                          borderRadius: 8,
                          marginBottom: 8,
                          fontSize: '0.85rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: '#93c5fd' }}>
                          <strong>
                            {m.senderName} {m.role === 'teacher' ? '(Host)' : ''}
                          </strong>
                          <span style={{ color: '#94a3b8' }}>{m.timestamp}</span>
                        </div>
                        <div style={{ marginTop: 3, color: '#f8fafc' }}>{m.text}</div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={sendChat} style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type a message..."
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #334155',
                      background: '#1e293b',
                      color: '#fff',
                      fontSize: '0.85rem',
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: 'none',
                      background: '#2563eb',
                      color: '#fff',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* BOTTOM CONTROL BAR */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              padding: '14px 16px',
              background: '#111827',
              borderTop: '1px solid #1f2937',
            }}
          >
            <button
              type="button"
              onClick={toggleMic}
              style={controlBtnStyle(audioEnabled ? '#334155' : '#dc2626')}
            >
              {audioEnabled ? '🎤 Mute' : '🔇 Unmute'}
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              style={controlBtnStyle(videoEnabled ? '#334155' : '#dc2626')}
            >
              {videoEnabled ? '📹 Stop Video' : '📷 Start Video'}
            </button>

            <button
              type="button"
              onClick={toggleScreenShare}
              style={controlBtnStyle(isScreenSharing ? '#16a34a' : '#334155')}
            >
              {isScreenSharing ? '🖥️ Stop Share' : '🖥️ Share Screen'}
            </button>

            <button
              type="button"
              onClick={toggleHand}
              style={controlBtnStyle(handRaised ? '#eab308' : '#334155', handRaised ? '#111827' : '#fff')}
            >
              {handRaised ? '✋ Lower Hand' : '✋ Raise Hand'}
            </button>

            <button
              type="button"
              onClick={() => setSidePanel((p) => (p === 'chat' ? null : 'chat'))}
              style={controlBtnStyle(sidePanel === 'chat' ? '#2563eb' : '#334155')}
            >
              💬 Chat ({chatMessages.length})
            </button>

            {isTeacher && (
              <>
                <button
                  type="button"
                  onClick={() => setSidePanel((p) => (p === 'lobby' ? null : 'lobby'))}
                  style={controlBtnStyle(
                    pendingList.length > 0 ? '#ca8a04' : sidePanel === 'lobby' ? '#2563eb' : '#334155'
                  )}
                >
                  👥 Admin Lobby {pendingList.length > 0 ? `(${pendingList.length} waiting)` : `(${approvedList.length})`}
                </button>

                <button
                  type="button"
                  disabled={sendingAttendance}
                  onClick={sendAttendancePopup}
                  style={controlBtnStyle('#16a34a')}
                >
                  {sendingAttendance ? 'Sending...' : '✅ Send Attendance Popup'}
                </button>

                <button
                  type="button"
                  onClick={muteAllStudents}
                  style={controlBtnStyle('#ea580c')}
                >
                  🔇 Mute All
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MINIMIZED FLOATING POPUP WINDOW (PICTURE-IN-PICTURE OVERLAY)
         ===================================================================== */}
      {isInCall && isMinimized && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            right: 20,
            width: 340,
            maxWidth: 'calc(100vw - 24px)',
            zIndex: 9999,
            background: '#111827',
            color: '#fff',
            borderRadius: 16,
            overflow: 'hidden',
            border: '1px solid #334155',
            boxShadow: '0 18px 44px rgba(0, 0, 0, 0.48)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '8px 12px',
              background: '#0f172a',
              borderBottom: '1px solid #1f2937',
              fontSize: '0.8rem',
            }}
          >
            <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              🔴 {activeRoom.subject_name} ({activeRoom.room_code})
            </strong>
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              style={{
                padding: '4px 9px',
                borderRadius: 6,
                border: 'none',
                background: '#2563eb',
                color: '#fff',
                fontWeight: 700,
                fontSize: '0.74rem',
                cursor: 'pointer',
              }}
            >
              ⤢ Expand
            </button>
          </div>

          <div style={{ height: 185, padding: 8 }}>
            <VideoTile
              stream={primaryRemote ? primaryRemote.stream : localDisplayStream}
              name={primaryRemote ? primaryRemote.user?.name : user?.full_name || 'You'}
              role={primaryRemote ? primaryRemote.user?.role : user?.role}
              isLocal={!primaryRemote}
              muted={!primaryRemote}
              audioEnabled={primaryRemote ? primaryRemote.audioEnabled : audioEnabled}
              videoEnabled={primaryRemote ? primaryRemote.videoEnabled : videoEnabled}
              isScreenSharing={primaryRemote ? primaryRemote.isScreenSharing : isScreenSharing}
              handRaised={primaryRemote ? primaryRemote.handRaised : handRaised}
              compact={true}
            />
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 6,
              padding: '8px 10px',
              background: '#0f172a',
              borderTop: '1px solid #1f2937',
            }}
          >
            <button
              type="button"
              onClick={toggleMic}
              style={{
                flex: 1,
                padding: '6px',
                borderRadius: 6,
                border: 'none',
                background: audioEnabled ? '#334155' : '#dc2626',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              {audioEnabled ? 'Mute' : 'Unmute'}
            </button>
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              style={{
                flex: 1,
                padding: '6px',
                borderRadius: 6,
                border: 'none',
                background: '#2563eb',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              Full Screen
            </button>
            <button
              type="button"
              onClick={isTeacher ? endClass : leaveCallStudent}
              style={{
                flex: 1,
                padding: '6px',
                borderRadius: 6,
                border: 'none',
                background: '#dc2626',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              {isTeacher ? 'End' : 'Leave'}
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          STUDENT LIVE ATTENDANCE CHECK POPUP MODAL
         ===================================================================== */}
      {!isTeacher && attendancePopup && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10001,
            background: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <form
            onSubmit={submitStudentAttendance}
            style={{
              width: '100%',
              maxWidth: 420,
              background: '#ffffff',
              color: '#0f172a',
              borderRadius: 18,
              padding: 24,
              boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span
                style={{
                  background: '#dcfce7',
                  color: '#166534',
                  padding: '4px 10px',
                  borderRadius: 999,
                  fontSize: '0.75rem',
                  fontWeight: 800,
                }}
              >
                LIVE ATTENDANCE CHECK
              </span>
              <span style={{ fontWeight: 800, color: '#dc2626', fontSize: '0.9rem' }}>
                ⏱ {attendanceSecondsLeft}s left
              </span>
            </div>

            <h3 style={{ margin: '6px 0 4px', fontSize: '1.2rem' }}>
              Mark Your Attendance
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: '0.88rem', color: '#475569' }}>
              Your teacher sent an attendance check for <strong>{attendancePopup.subject}</strong>. Tick the box below to be marked present.
            </p>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '14px',
                borderRadius: 12,
                border: attendanceChecked ? '2px solid #16a34a' : '2px solid #cbd5e1',
                background: attendanceChecked ? '#f0fdf4' : '#f8fafc',
                cursor: 'pointer',
                marginBottom: 16,
                fontWeight: 700,
              }}
            >
              <input
                type="checkbox"
                checked={attendanceChecked}
                onChange={(e) => setAttendanceChecked(e.target.checked)}
                style={{ width: 20, height: 20, accentColor: '#16a34a', cursor: 'pointer' }}
              />
              <span>Yes, I am present in this class</span>
            </label>

            {attendanceResult && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  background: attendanceResult.startsWith('Error:') ? '#fee2e2' : '#dcfce7',
                  color: attendanceResult.startsWith('Error:') ? '#991b1b' : '#166534',
                }}
              >
                {attendanceResult}
              </div>
            )}

            <button
              type="submit"
              disabled={!attendanceChecked || attendanceSubmitting}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: 10,
                border: 'none',
                background: attendanceChecked ? '#16a34a' : '#94a3b8',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.95rem',
                cursor: attendanceChecked ? 'pointer' : 'not-allowed',
              }}
            >
              {attendanceSubmitting ? 'Recording Attendance...' : 'Confirm Attendance ✓'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

const controlBtnStyle = (background, color = '#ffffff') => ({
  padding: '10px 15px',
  borderRadius: 10,
  border: 'none',
  background,
  color,
  fontWeight: 700,
  fontSize: '0.86rem',
  cursor: 'pointer',
});