// Микрофон с усилением: распознаватель плохо ловит негромкую речь и голос издалека.
export type Microphone = { track: MediaStreamTrack; alive: () => boolean; level: () => number; close: () => void };

/** null — усилить звук нельзя, браузер возьмёт микрофон сам. */
export async function openMicrophone(): Promise<Microphone | null> {
  // На телефонах распознавание не принимает готовую дорожку, а занятый микрофон ему мешает.
  if (/Android|iPhone|iPad/i.test(navigator.userAgent)) return null;
  try {
    // Шумоподавление выключено: тихий голос оно принимает за шум.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
    const context = new AudioContext();
    await context.resume();
    // Замер в Chrome: голос издалека (−50 дБ) становится громче на 18 дБ, вблизи (−20 дБ) почти не меняется.
    const boost = new GainNode(context, { gain: 2 });
    const compressor = new DynamicsCompressorNode(context, { threshold: -40, knee: 30, ratio: 12, attack: 0.003, release: 0.25 });
    const analyser = new AnalyserNode(context, { fftSize: 1024 });
    const output = new MediaStreamAudioDestinationNode(context);
    const source = context.createMediaStreamSource(stream);
    source.connect(boost).connect(compressor).connect(output);
    source.connect(analyser); // громкость показываем настоящую, до усиления
    const samples = new Float32Array(analyser.fftSize);
    return {
      track: output.stream.getAudioTracks()[0],
      /** false, если микрофон отключили. */
      alive: () => stream.active,
      /** Громкость от 0 до 1 в децибельной шкале: тишина — 0, голос издалека — около трети, речь вблизи — выше половины. */
      level() {
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        return Math.min(1, Math.max(0, (20 * Math.log10(rms || 1e-6) + 60) / 50));
      },
      close() { [...stream.getTracks(), ...output.stream.getTracks()].forEach(track => track.stop()); void context.close(); },
    };
  } catch { return null; }
}
