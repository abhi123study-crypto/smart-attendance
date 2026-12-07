import { useEffect, useRef, useState } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';

export default function MobileQRScanner({ token, apiBase = '' }) {
  const [status, setStatus] = useState(null);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    let isMounted = true;
    const container = document.getElementById('qr-reader');
    if (container) container.innerHTML = '';

    const scanner = new Html5QrcodeScanner(
      'qr-reader',
      {
        fps: 10,
        qrbox: { width: 240, height: 240 },
        rememberLastUsedCamera: true,
      },
      false
    );

    const onScanSuccess = async (decodedText) => {
      if (!isMounted || isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setStatus({ type: 'info', text: 'Verifying QR code & location...' });

      const getCoords = () =>
        new Promise((resolve) => {
          if (!navigator.geolocation) return resolve({});
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
            () => resolve({}),
            { enableHighAccuracy: true, timeout: 5000 }
          );
        });

      try {
        const coords = await getCoords();
        const res = await fetch(`${apiBase}/api/mark-attendance`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            qrToken: decodedText,
            ...coords,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Attendance failed');

        if (isMounted) {
          setStatus({ type: 'success', text: data.message || 'Attendance recorded!' });
        }
      } catch (err) {
        if (isMounted) {
          setStatus({ type: 'error', text: err.message });
        }
      } finally {
        setTimeout(() => {
          isSubmittingRef.current = false;
        }, 3000);
      }
    };

    scanner.render(onScanSuccess, () => {});

    return () => {
      isMounted = false;
      scanner.clear().catch(() => {});
    };
  }, [token, apiBase]);

  const badgeStyle = {
    padding: '12px',
    borderRadius: 8,
    marginBottom: 14,
    fontWeight: 500,
    background:
      status?.type === 'success' ? '#dcfce7' : status?.type === 'error' ? '#fee2e2' : '#dbeafe',
    color:
      status?.type === 'success' ? '#166534' : status?.type === 'error' ? '#991b1b' : '#1e40af',
  };

  return (
    <div style={{ textAlign: 'center', padding: '1rem', border: '1px solid #e5e7eb', borderRadius: 12 }}>
      <h3 style={{ marginBottom: 6 }}>Student QR Scanner</h3>
      <p style={{ color: '#4b5563', fontSize: '0.9rem', marginBottom: 14 }}>
        Point your camera at the Teacher&apos;s QR code to mark attendance
      </p>

      {status && <div style={badgeStyle}>{status.text}</div>}

      <div id="qr-reader" style={{ width: '100%', maxWidth: 360, margin: '0 auto' }} />
    </div>
  );
}