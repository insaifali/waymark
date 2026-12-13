let audio: AudioContext | undefined;
const key = (userId: string) => 'waymark:notification-sound:' + userId;
const fallback = new Map<string, boolean>();

export function soundEnabled(userId: string) {
  try {
    return localStorage.getItem(key(userId)) !== 'off';
  } catch {
    return fallback.get(userId) ?? true;
  }
}
export function setSound(userId: string, enabled: boolean) {
  fallback.set(userId, enabled);
  try {
    localStorage.setItem(key(userId), enabled ? 'on' : 'off');
    return true;
  } catch {
    return false;
  }
}

// A blocked resume can stay pending until a gesture. Expire the alert instead of
// replaying it much later when the user clicks.
async function unlock() {
  try {
    if (!audio || audio.state === 'closed') audio = new AudioContext();
    if (audio.state !== 'running') {
      await Promise.race([
        audio.resume(),
        new Promise<void>((resolve) => setTimeout(resolve, 800)),
      ]);
    }
    return audio.state === 'running';
  } catch {
    return false;
  }
}
export function listenForAudioGesture(userId: string, onReady: () => void) {
  function activate() {
    if (!soundEnabled(userId) || audio?.state === 'running') return;
    void unlock().then((ok) => {
      if (ok) onReady();
    });
  }
  window.addEventListener('pointerup', activate, true);
  window.addEventListener('click', activate, true);
  window.addEventListener('keydown', activate, true);
  return () => {
    window.removeEventListener('pointerup', activate, true);
    window.removeEventListener('click', activate, true);
    window.removeEventListener('keydown', activate, true);
  };
}

function chime(ctx: AudioContext) {
  const start = ctx.currentTime;
  for (const [frequency, offset] of [
    [659.25, 0],
    [987.77, 0.16],
  ] as const) {
    const tone = ctx.createOscillator();
    const volume = ctx.createGain();
    const at = start + offset;
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.22, at + 0.014);
    volume.gain.linearRampToValueAtTime(0.17, at + 0.09);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.48);
    tone.connect(volume).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + 0.49);
  }
}

export async function previewSound() {
  if (!(await unlock()) || !audio) return false;
  chime(audio);
  return true;
}

export async function playNotification(userId: string, id: string, onBlocked: () => void) {
  if (!soundEnabled(userId)) return;
  if (!(await unlock())) {
    if (soundEnabled(userId) && document.visibilityState === 'visible') onBlocked();
    return;
  }
  const recentKey = key(userId) + ':recent';
  function playOnce() {
    if (!audio || audio.state !== 'running' || !soundEnabled(userId)) return;
    try {
      const recent = (localStorage.getItem(recentKey) ?? '').split(',');
      if (recent.includes(id)) return;
      localStorage.setItem(recentKey, [id, ...recent.slice(0, 15)].join(','));
    } catch {
      // Audio can still play when browser storage is unavailable.
    }
    chime(audio);
  }
  // Serialize simultaneous deliveries to open tabs on the same browser.
  if (navigator.locks) void navigator.locks.request(recentKey, playOnce).catch(playOnce);
  else playOnce();
}
