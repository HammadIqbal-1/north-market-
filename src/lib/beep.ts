import { readPref } from "@/features/settings/prefs";

let ctx: AudioContext | undefined;

/** Short tone so people scanning without looking at the screen know it registered (high) or failed (low). */
export function beep(ok: boolean) {
  if (!readPref("scanSound")) return;
  try {
    ctx ??= new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = ok ? 1100 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.08 : 0.25));
  } catch {
    // Audio is a nicety; never block scanning.
  }
}
