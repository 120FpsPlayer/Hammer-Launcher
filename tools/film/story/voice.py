"""The boy's voice (TikTok #22): Supertonic 3 (Supertone; code MIT, model OpenRAIL-M) through sherpa-onnx, one of the model's own ready voices –
nobody's voice is copied.   python voice.py <model folder> <out folder> [sid …]"""
import sys, os, json
import numpy as np, soundfile as sf, sherpa_onnx as so
def load(d, threads=4):
    p = lambda n: os.path.join(d, n); c = so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(supertonic=so.OfflineTtsSupertonicModelConfig(duration_predictor=p('duration_predictor.int8.onnx'), text_encoder=p('text_encoder.int8.onnx'), vector_estimator=p('vector_estimator.int8.onnx'), vocoder=p('vocoder.int8.onnx'), tts_json=p('tts.json'), unicode_indexer=p('unicode_indexer.bin'), voice_style=p('voice.bin')), num_threads=threads, provider='cpu')); return so.OfflineTts(c)
def say(t, text, sid, speed=1.05, steps=16, seed=0):
    g = so.GenerationConfig(); g.sid = sid; g.speed = speed; g.num_steps = steps; g.silence_scale = .2; g.extra = {'lang': 'pl', **({'seed': str(seed)} if seed else {})}; a = t.generate(text, g); return np.asarray(a.samples, np.float32), a.sample_rate
def pitch(x, sr):
    """Median and spread of the voice's pitch (autocorrelation)."""
    n = int(sr * .04); h = int(sr * .01); f0 = []; e = np.sqrt(np.mean(x ** 2)) * .5
    for i in range(0, len(x) - n, h):
        w = x[i:i + n]; w = w - w.mean()
        if np.sqrt(np.mean(w ** 2)) < e: continue
        r = np.correlate(w, w, 'full')[n - 1:]; lo, hi = int(sr / 420), int(sr / 70); k = lo + int(np.argmax(r[lo:hi]))
        if r[k] > .45 * r[0]: f0.append(sr / k)
    return (float(np.median(f0)), float(np.percentile(f0, 10)), float(np.percentile(f0, 90))) if f0 else (0, 0, 0)
if __name__ == '__main__':
    d, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True); t = load(d); print('speakers', t.num_speakers, 'rate', t.sample_rate); T = 'Czekaj, czekaj… co to jest?! Hammer Launcher? Dobra, sprawdzam. O kurde, ale to wygląda! Sam zobacz, link masz w bio.'
    for sid in [int(v) for v in sys.argv[3:]] or range(t.num_speakers): x, sr = say(t, T, sid); sf.write(f'{out}/v{sid}.wav', x, sr); print(sid, f'{len(x) / sr:.2f}s', 'pitch %.0f (%.0f–%.0f)' % pitch(x, sr), 'peak %.2f' % np.abs(x).max())
