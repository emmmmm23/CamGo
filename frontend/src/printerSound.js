// Synthesised photo-booth printer: a motor whir with paper rustle for each feed, and a soft clack when the strip drops.
// Made with Web Audio so there is no sound file to load. Browsers only allow audio after a tap, so call unlock() from one.
let context, noise;

export function unlockPrinterSound() {
  const Context = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Context) return;
  context ||= new Context();
  if (context.state === 'suspended') context.resume().catch(() => {});
}

function noiseBuffer() {
  if (noise) return noise;
  noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function envelope(gain, at, duration, peak) {
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + .025);
  gain.gain.setValueAtTime(peak, at + Math.max(.03, duration - .05));
  gain.gain.linearRampToValueAtTime(0, at + duration);
}

function whir(output, at, duration) {
  const motor = context.createOscillator();
  motor.type = 'sawtooth';
  motor.frequency.setValueAtTime(58, at);
  motor.frequency.linearRampToValueAtTime(92, at + .07); // the motor spins up
  const body = context.createBiquadFilter();
  body.type = 'lowpass'; body.frequency.value = 520;
  const motorGain = context.createGain();
  envelope(motorGain, at, duration, .16);
  motor.connect(body).connect(motorGain).connect(output);
  motor.start(at); motor.stop(at + duration + .02);

  const rustle = context.createBufferSource();
  rustle.buffer = noiseBuffer(); rustle.loop = true;
  const paper = context.createBiquadFilter();
  paper.type = 'bandpass'; paper.frequency.value = 2400; paper.Q.value = .7;
  const paperGain = context.createGain();
  envelope(paperGain, at, duration, .05);
  rustle.connect(paper).connect(paperGain).connect(output);
  rustle.start(at); rustle.stop(at + duration + .02);
}

function clack(output, at, level = .22) {
  const tick = context.createBufferSource();
  tick.buffer = noiseBuffer();
  const tone = context.createBiquadFilter();
  tone.type = 'bandpass'; tone.frequency.value = 900; tone.Q.value = 1.4;
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, at);
  gain.gain.exponentialRampToValueAtTime(.001, at + .07);
  tick.connect(tone).connect(gain).connect(output);
  tick.start(at); tick.stop(at + .08);
}

// feeds: [[startMs, durationMs], ...] matching the on-screen feed. Returns a stop() for a print that is cancelled.
export function playPrinterSound(feeds) {
  if (!context || context.state !== 'running') return () => {};
  const output = context.createGain();
  output.connect(context.destination);
  const start = context.currentTime + .02;
  feeds.forEach(([at, duration], index) => {
    whir(output, start + at / 1000, duration / 1000);
    clack(output, start + at / 1000, .08); // rollers engage
    if (index === feeds.length - 1) clack(output, start + (at + duration) / 1000); // the strip drops free
  });
  return () => { output.gain.setValueAtTime(0, context.currentTime); output.disconnect(); };
}
