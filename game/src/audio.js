// Sound, synthesised live: no audio files, no network. A quiet ambient pad,
// engine noise while thrusting, a scan tone that climbs with the lock, and
// short stingers for discoveries, docking, hits and purchases. The context
// starts on the first user gesture (browsers insist); M mutes. Everything is
// guarded so a browser without WebAudio simply plays silent.
import {
  EVENT_ANOMALY, EVENT_BUY, EVENT_DAY, EVENT_DOCK, EVENT_HIT, EVENT_OVER,
  EVENT_PICKUP, EVENT_SURVEY,
} from './world.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let thrustGain = null;
  let scanOsc = null;
  let scanGain = null;
  let muted = false;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      ctx = new AudioCtor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);

      // Ambient pad: two detuned sines breathing slowly under everything.
      const padGain = ctx.createGain();
      padGain.gain.value = 0.035;
      padGain.connect(master);
      for (const freq of [110, 164.8, 220.5]) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(padGain);
        osc.start();
      }
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.015;
      lfo.connect(lfoGain);
      lfoGain.connect(padGain.gain);
      lfo.start();

      // Engine: looped noise through a lowpass, gain follows the throttle.
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = 420;
      thrustGain = ctx.createGain();
      thrustGain.gain.value = 0;
      noise.connect(noiseFilter);
      noiseFilter.connect(thrustGain);
      thrustGain.connect(master);
      noise.start();

      // Scan tone: one sine whose pitch climbs with scan progress.
      scanOsc = ctx.createOscillator();
      scanOsc.type = 'sine';
      scanOsc.frequency.value = 520;
      scanGain = ctx.createGain();
      scanGain.gain.value = 0;
      scanOsc.connect(scanGain);
      scanGain.connect(master);
      scanOsc.start();
    } catch {
      ctx = null;
    }
  }

  function tone(freq, seconds, type = 'sine', volume = 0.16, delay = 0, slideTo = null) {
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + seconds + 0.05);
    } catch {
      // A failed stinger is not worth breaking the frame over.
    }
  }

  function thud(volume = 0.3, freq = 90) {
    tone(freq, 0.28, 'sine', volume, 0, freq * 0.45);
    tone(freq * 2.7, 0.12, 'triangle', volume * 0.4);
  }

  /** Per-frame continuous sound: engine and scan tone follow the state. */
  function frame(state, playing) {
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const thrustTarget = playing && state.ship.thrusting && !state.docked ? 0.11 : 0;
      thrustGain.gain.setTargetAtTime(thrustTarget, now, 0.08);
      let scanTarget = 0;
      if (playing && state.scan.kind) {
        const body = state.scan.kind === 'planet' ? state.planets[state.scan.index]
          : state.scan.kind === 'anomaly' ? state.anomalies[state.scan.index]
          : state.scan.kind === 'derelict' ? state.derelicts[state.scan.index]
          : state.comet;
        const fraction = Math.min(1, body.progress / state.scan.needed);
        if (fraction > 0) {
          scanTarget = 0.05;
          scanOsc.frequency.setTargetAtTime(520 + fraction * 560, now, 0.05);
        }
      }
      scanGain.gain.setTargetAtTime(scanTarget, now, 0.06);
    } catch {
      // See tone().
    }
  }

  /** One-shot stingers for the world's event mask. */
  function events(mask, state) {
    if (!ctx || mask === 0) return;
    if (mask & EVENT_SURVEY) {
      tone(660, 0.35, 'sine', 0.16);
      tone(990, 0.5, 'sine', 0.14, 0.09);
    }
    if (mask & EVENT_ANOMALY) {
      tone(880, 0.3, 'triangle', 0.14);
      tone(1174, 0.3, 'triangle', 0.12, 0.08);
      tone(1568, 0.45, 'triangle', 0.1, 0.16);
    }
    if (mask & EVENT_BUY) {
      tone(784, 0.25, 'square', 0.06);
      tone(1046, 0.25, 'square', 0.06, 0.08);
      tone(1318, 0.4, 'square', 0.06, 0.16);
    }
    if (mask & EVENT_DOCK) thud(0.22, 120);
    if (mask & EVENT_PICKUP) tone(1180, 0.16, 'sine', 0.1, 0, 1560);
    if (mask & EVENT_HIT) thud(0.34, 80);
    if (mask & EVENT_DAY) {
      if (state.flare) {
        tone(392, 0.3, 'triangle', 0.14);
        tone(311, 0.45, 'triangle', 0.14, 0.18);
      } else {
        tone(523, 0.3, 'sine', 0.08);
      }
    }
    if (mask & EVENT_OVER) {
      if (state.overReason === 'complete') {
        tone(523, 0.5, 'sine', 0.15);
        tone(659, 0.5, 'sine', 0.15, 0.14);
        tone(784, 0.8, 'sine', 0.16, 0.28);
      } else {
        tone(330, 0.9, 'sawtooth', 0.08, 0, 82);
      }
    }
  }

  function toggleMute() {
    muted = !muted;
    if (ctx && master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  return { unlock, frame, events, toggleMute };
}
