'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPinOff, Radio, ShieldCheck } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { geoErrorMessage } from '../maps/LocationPicker';
import { Button, Notice } from '../ui';

const SEND_EVERY_MS = 20_000;

/**
 * Consent-based live location for ONE accepted enquiry.
 * - Nothing is tracked until the agent taps "Share live location".
 * - Location is sent only while this page is open and sharing is on.
 * - The server stops tracking automatically on completion / cancellation.
 */
export function LiveLocation({ enquiryId, serverActive, canTrack, onChange }: { enquiryId: string; serverActive: boolean; canTrack: boolean; onChange: () => void }) {
  const [watching, setWatching] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'amber' | 'red' | 'blue'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastSent, setLastSent] = useState<Date | null>(null);
  const watchId = useRef<number | null>(null);
  const lastPos = useRef<GeolocationPosition | null>(null);
  const lastSentAt = useRef(0);

  const stopWatch = () => {
    if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    setWatching(false);
  };

  async function send(p: GeolocationPosition, force = false) {
    const now = Date.now();
    if (!force && now - lastSentAt.current < SEND_EVERY_MS) return;
    lastSentAt.current = now;
    try {
      await api(`/api/enquiries/${enquiryId}/tracking`, { body: { action: 'update', lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } });
      setLastSent(new Date());
      setMsg(null);
    } catch (e) {
      const ae = e as ApiClientError;
      if (ae.status === 429) return; // server throttle; next tick will send
      if (ae.status === 409) {
        stopWatch();
        setMsg({ tone: 'blue', text: ae.message });
        onChange();
        return;
      }
      setMsg({ tone: 'amber', text: ae.message });
    }
  }

  function startWatch() {
    if (!('geolocation' in navigator)) {
      setMsg({ tone: 'red', text: 'This browser cannot share location.' });
      return;
    }
    stopWatch();
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        lastPos.current = p;
        setWatching(true);
        void send(p);
      },
      (err) => {
        setMsg({ tone: 'red', text: geoErrorMessage(err) });
        if (err.code === 1) stopWatch();
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    setWatching(true);
  }

  // Sending happens only while the server has sharing on AND this device is watching.
  const sending = serverActive && watching;

  // Keep sending even if the device is stationary (watchPosition only fires on movement).
  useEffect(() => {
    if (!sending) return;
    const t = setInterval(() => lastPos.current && void send(lastPos.current), SEND_EVERY_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sending]);

  // Release the GPS when the server says sharing ended (completed / cancelled / stopped elsewhere).
  useEffect(() => {
    if (!serverActive && watchId.current != null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, [serverActive]);

  useEffect(() => () => stopWatch(), []);

  async function start() {
    setBusy(true);
    try {
      await api(`/api/enquiries/${enquiryId}/tracking`, { body: { action: 'start' } });
      lastSentAt.current = 0;
      startWatch();
      onChange();
    } catch (e) {
      setMsg({ tone: 'red', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    setBusy(true);
    stopWatch();
    try {
      await api(`/api/enquiries/${enquiryId}/tracking`, { body: { action: 'stop' } });
      onChange();
    } catch (e) {
      setMsg({ tone: 'red', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (!canTrack && !serverActive) return null;

  return (
    <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Radio className={sending ? 'mt-0.5 size-5 animate-pulse text-sky-600' : 'mt-0.5 size-5 text-slate-400'} />
          <div>
            <p className="font-semibold text-slate-900">{serverActive ? (sending ? 'Sharing live location' : 'Sharing is on — not sending from this device') : 'Live location is off'}</p>
            <p className="text-xs text-slate-600">
              {sending && lastSent ? `Last sent ${lastSent.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}. ` : ''}
              Shared only with this customer, only for this visit. Stops automatically when the job ends.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {serverActive && !sending && (
            <Button size="sm" onClick={startWatch}>
              Resume on this device
            </Button>
          )}
          {serverActive ? (
            <Button size="sm" variant="outline" onClick={stop} loading={busy}>
              <MapPinOff className="size-4" /> Stop sharing
            </Button>
          ) : (
            <Button size="sm" onClick={start} loading={busy}>
              <ShieldCheck className="size-4" /> Share live location
            </Button>
          )}
        </div>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
