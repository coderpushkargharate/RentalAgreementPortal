'use client';

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { MapPinOff, Radio, ShieldCheck } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { geoErrorMessage } from '../maps/LocationPicker';
import { Button, Notice } from '../ui';

const SEND_EVERY_MS = 20_000;
// Remembers that THIS device is the one sharing, so a reload resumes by itself while
// another device (an office computer, say) never starts sending its own position.
const deviceKey = (id: string) => `live-location:${id}`;
const remember = (id: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(deviceKey(id), '1');
    else localStorage.removeItem(deviceKey(id));
  } catch {
    // Storage blocked: the agent can still tap Resume.
  }
};

// Set when the agent accepts (they were told sharing starts); used once by the job page.
const openKey = (id: string) => `live-location-open:${id}`;
export const shareOnOpen = (id: string) => {
  try {
    sessionStorage.setItem(openKey(id), '1');
  } catch {}
};

export type LiveLocationHandle = { start: () => Promise<void> };

/**
 * Consent-based live location for ONE accepted enquiry.
 * - Nothing is tracked until the agent accepts the job (the offer says that sharing starts),
 *   taps "Share live location", or starts travelling with the "share" box ticked.
 *   The browser also asks for permission; refusing it turns sharing off.
 * - Location is sent only while this page is open and sharing is on.
 * - The server stops tracking automatically on completion / cancellation.
 */
export function LiveLocation({ ref, enquiryId, serverActive, canTrack, onChange }: { ref?: Ref<LiveLocationHandle>; enquiryId: string; serverActive: boolean; canTrack: boolean; onChange: () => void }) {
  const [watching, setWatching] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'amber' | 'red' | 'blue'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastSent, setLastSent] = useState<Date | null>(null);
  const watchId = useRef<number | null>(null);
  const lastPos = useRef<GeolocationPosition | null>(null);
  const lastSentAt = useRef(0);
  const starting = useRef(false);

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
        if (err.code === 1) void stop();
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

  // Resume after a reload on the device that was sharing.
  useEffect(() => {
    if (!serverActive || watchId.current != null) return;
    let mine = false;
    try {
      mine = localStorage.getItem(deviceKey(enquiryId)) === '1';
    } catch {}
    if (!mine) return;
    const t = setTimeout(startWatch, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverActive, enquiryId]);

  // Phones stop sending when the screen locks, so keep it on while sharing (where supported).
  useEffect(() => {
    if (!sending || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then((l) => (ended ? void l.release() : (lock = l)), () => null);
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [sending]);

  async function start() {
    if (starting.current || (serverActive && watchId.current != null)) return;
    starting.current = true;
    setBusy(true);
    try {
      await api(`/api/enquiries/${enquiryId}/tracking`, { body: { action: 'start' } });
      remember(enquiryId, true);
      if (watchId.current == null) {
        lastSentAt.current = 0;
        startWatch();
      }
      onChange();
    } catch (e) {
      setMsg({ tone: 'red', text: (e as Error).message });
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }
  async function stop() {
    setBusy(true);
    remember(enquiryId, false);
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

  useImperativeHandle(ref, () => ({ start }));

  // Just accepted: begin sharing, once.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (!sessionStorage.getItem(openKey(enquiryId))) return;
        sessionStorage.removeItem(openKey(enquiryId));
      } catch {
        return;
      }
      void start();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enquiryId]);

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
              Shared only with this customer, only for this visit. Keep this page open while travelling. Stops automatically when the job ends.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {serverActive && !sending && (
            <Button
              size="sm"
              onClick={() => {
                remember(enquiryId, true);
                startWatch();
              }}
            >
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
