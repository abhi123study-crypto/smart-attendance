import { useEffect, useRef, useState } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';

export default function MobileQRScanner({ token, apiBase, onSuccess }) {
  const baseUrl = (apiBase || import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const [status, setStatus] = useState({ type: '', message: '' });
  const isSubmitting = useRef(false);

  useEffect(() => {
    const scanner = new Html5QrcodeScanner(
      'qr-reader',
      { fps: 10, qrbox: { width: 240, height: 240 } },
      false
    );

    const handleScanSuccess = async (decodedText) => {
      if (isSubmitting.current) return;
      isSubmitting.current = true;
      setStatus({ type: 'info', message: 'Verifying QR code...' });

      const sendAttendance = async (latitude = null, longitude = null) => {
        try {
          const res = await fetch(`${baseUrl}/api/mark-attendance`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              qrToken: decodedText.trim(),
              latitude,
              longitude,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Failed to mark attendance');
          }
          setStatus({ type: 'success', message: data.message || 'Attendance recorded!' });
          if (onSuccess) onSuccess();
        } catch (err) {
          setStatus({ type: 'error', message: err.message });
          // Allow retry after 2.5 seconds on error
          setTimeout(() => {
            isSubmitting.current = false;
          }, 2500);
        }
      };

      if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => sendAttendance(pos.coords.latitude, pos.coords.longitude),
          () => sendAttendance(null, null),
          { timeout: 4000 }
        );
      } else {
        sendAttendance(null, null);
      }
    };

    scanner.render(handleScanSuccess, () => {});

    return () => {
      scanner.clear().catch(() => {});
    };
  }, [token, baseUrl, onSuccess]);

  return (
    <div style={{ maxWidth: 420, margin: '0 auto', textAlign: 'center', padding: '1rem' }}>
      <h3 style={{ marginBottom: 8 }}>Scan Classroom QR Code</h3>
      <p style={{ fontSize: '0.88rem', color: '#4b5563', marginBottom: 14 }}>
        Point your camera at the teacher&apos;s screen to mark attendance
      </p>

      <div id="qr-reader" style={{ width: '100%', borderRadius: 12, overflow: 'hidden' }} />

      {status.message && (
        <div
          style={{
            marginTop: 14,
            padding: '12px 14px',
            borderRadius: 10,
            fontWeight: 600,
            fontSize: '0.92rem',
            background:
              status.type === 'success'
                ? '#dcfce7'
                : status.type === 'error'
                ? '#fee2e2'
                : '#eff6ff',
            color:
              status.type === 'success'
                ? '#166534'
                : status.type === 'error'
                ? '#991b1b'
                : '#1d4ed8',
          }}
        >
          {status.message}
        </div>
      )}
    </div>
  );
}