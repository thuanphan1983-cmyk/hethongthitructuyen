// Trình tạo hiệu ứng âm thanh gọn nhẹ bằng Web Audio API (không cần file MP3 ngoài, chạy 100% offline/client)

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.16,
  delaySec = 0
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Bỏ qua nếu trình duyệt chặn autoplay AudioContext trước khi người dùng chạm màn hình
  }
}

export const gameSoundEffects = {
  tick(enabled: boolean): void {
    if (!enabled) return;
    playTone(880, 0.06, 'triangle', 0.07);
  },
  flip(enabled: boolean): void {
    if (!enabled) return;
    playTone(523.25, 0.08, 'sine', 0.1, 0);
    playTone(659.25, 0.1, 'sine', 0.1, 0.06);
  },
  reveal(enabled: boolean): void {
    if (!enabled) return;
    playTone(587.33, 0.1, 'triangle', 0.12, 0);
    playTone(880, 0.16, 'triangle', 0.12, 0.08);
  },
  correct(enabled: boolean): void {
    if (!enabled) return;
    playTone(523.25, 0.12, 'triangle', 0.15, 0);
    playTone(659.25, 0.12, 'triangle', 0.15, 0.09);
    playTone(783.99, 0.22, 'triangle', 0.17, 0.18);
  },
  wrong(enabled: boolean): void {
    if (!enabled) return;
    playTone(220, 0.16, 'sawtooth', 0.09, 0);
    playTone(175, 0.22, 'sawtooth', 0.09, 0.12);
  },
  victory(enabled: boolean): void {
    if (!enabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      playTone(n, idx === notes.length - 1 ? 0.42 : 0.14, 'triangle', 0.16, idx * 0.1);
    });
  },
};
