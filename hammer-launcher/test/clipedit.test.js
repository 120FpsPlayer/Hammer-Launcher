'use strict';

/* „Montaż” of a clip: reading an MP4 back (js/mp4read.js), the arithmetic of a project (js/clipmath.js) and what touches the disk (src/main/clipedit.js). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tmpDir } = require('./helpers');
const { mp4, pieces } = require('../src/renderer/js/mp4');
const READ = require('../src/renderer/js/mp4read');
const M = require('../src/renderer/js/clipmath');
const { createClipEdit, montageName, registerClipEdit, LOOPS } = require('../src/main/clipedit');

const from = (bytes) => ({ size: bytes.length, read: async (at, n) => bytes.subarray(at, at + n) });
const near = (a, b, by = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} ≈ ${b}`);

/* ── the reader ── */
const AVCC = new Uint8Array([1, 0x64, 0x00, 0x1f, 0xff, 0xe1, 0, 4, 0x67, 0x64, 0, 0x1f, 1, 0, 2, 0x68, 0xee]);
const chunk = (n, size) => Uint8Array.from({ length: size }, (_, i) => (n * 31 + i) & 255);
function ourFilm({ wait = 0 } = {}) {
  // as a recording is: uneven times, a key picture now and then, the sound a moment later
  const at = [0, 33_100, 70_200, 100_000, 133_400, 166_700, 199_900];
  const video = { width: 1280, height: 720, description: AVCC, chunks: at.map((t, i) => ({ data: chunk(i, 900 + i * 37), at: 5_000_000 + t, key: i % 3 === 0 })) };
  const audio = { rate: 48000, channels: 2, description: new Uint8Array([0x11, 0x90]), chunks: Array.from({ length: 9 }, (_, i) => ({ data: chunk(50 + i, 200 + i), at: 5_000_000 + wait + Math.round((i * 1024 * 1e6) / 48000) })) };
  return { video, audio };
}

test('what our writer packs, our reader gives back: every picture and every bit of sound, their times, the settings of the codecs', async () => {
  for (const wait of [0, 40_000]) {
    const film = ourFilm({ wait });
    const { size, read } = from(mp4(film));
    const got = await READ.open(read, size);
    assert.equal(got.video.codec, 'avc1.64001f');
    assert.deepEqual([got.video.width, got.video.height, got.video.turned], [1280, 720, 0]);
    assert.deepEqual([...got.video.description], [...AVCC]);
    assert.deepEqual(got.video.samples.map((s) => s.key), film.video.chunks.map((c) => c.key));
    got.video.samples.forEach((s, i) => near(s.at, film.video.chunks[i].at - 5_000_000, 20, 'picture'));
    assert.deepEqual([got.audio.codec, got.audio.rate, got.audio.channels], ['mp4a.40.2', 48000, 2]);
    assert.deepEqual([...got.audio.description], [0x11, 0x90]);
    near(got.audio.samples[0].at, wait, 1000, 'the sound begins where it began');
    const feed = READ.feeder(read, size, got.video.samples);
    for (const [i, c] of film.video.chunks.entries()) assert.deepEqual([...(await feed(i))], [...c.data]);
    const heard = READ.feeder(read, size, got.audio.samples);
    assert.deepEqual([...(await heard(8))], [...film.audio.chunks[8].data]);
    near(got.duration, 0.2332, 0.001, 'as long as its pictures');
  }
  const part = pieces(ourFilm());
  assert.equal(part.size, mp4(ourFilm()).length, 'the pieces are the whole file');
  assert.equal(part.data.length, 16);
});

test('the reader reads ahead in big pieces and is never confused by two asking at once', async () => {
  const film = ourFilm();
  const bytes = mp4(film);
  let reads = 0;
  const read = async (at, n) => {
    reads += 1;
    await new Promise((r) => setTimeout(r, n % 7));
    return bytes.subarray(at, at + n);
  };
  const { video } = await READ.open(read, bytes.length);
  reads = 0;
  const feed = READ.feeder(read, bytes.length, video.samples);
  const all = await Promise.all(video.samples.map((_, i) => feed(i)));
  all.forEach((d, i) => assert.equal(d.length, video.samples[i].size));
  assert.equal(reads, 1, 'one piece holds them all');
});

test('what is no film the editor can open is said plainly', async () => {
  const open = (bytes) => READ.open(from(bytes).read, bytes.length);
  await assert.rejects(open(new Uint8Array(40)), /uszkodzony/);
  await assert.rejects(open(Buffer.from('to nie jest film, tylko tekst w pliku mp4')), /uszkodzony/);
  const whole = Buffer.from(mp4(ourFilm()));
  await assert.rejects(open(whole.subarray(0, 200)), /uszkodzony/, 'cut off in the middle of its index');
  const hevc = Buffer.from(whole);
  hevc.write('hvc1', hevc.indexOf('avc1', hevc.indexOf('stsd')), 'latin1');
  await assert.rejects(open(hevc), /nie jest w formacie H\.264/);
  const box = (type, n = 8) => Buffer.concat([Buffer.from([0, 0, 0, n]), Buffer.from(type), Buffer.alloc(n - 8)]);
  await assert.rejects(open(Buffer.concat([box('ftyp', 16), box('moof', 16), box('mdat', 16)])), /zapisz go ponownie jako zwykły MP4/);
});

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('an ordinary MP4 of another program: pictures out of order, the index at the end, a track that begins later', { skip: !ffmpeg && 'no ffmpeg here' }, async () => {
  const file = path.join(tmpDir('mp4'), 'x.mp4');
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=25:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'libx264', '-bf', '3', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
  assert.equal(r.status, 0, String(r.stderr));
  const { size, read } = from(fs.readFileSync(file));
  const got = await READ.open(read, size);
  assert.equal(got.video.samples.length, 50);
  assert.ok(got.video.samples.some((s, i, all) => i && s.at < all[i - 1].at), 'they are unpacked in another order than shown');
  const shown = got.video.samples.map((s) => s.at).sort((a, b) => a - b);
  shown.forEach((t, i) => near(t, i * 40_000, 2, 'picture'));
  near(got.duration, 2, 0.001);
  assert.equal(READ.pace(got.video.samples), 25);
  assert.equal(got.audio.rate, 44100);
  // byte for byte what ffmpeg itself says lies there
  const probe = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_packets', '-of', 'json', file]).stdout);
  probe.packets.forEach((p, i) => assert.deepEqual([Number(p.pos), Number(p.size), p.flags.startsWith('K')], [got.video.samples[i].offset, got.video.samples[i].size, got.video.samples[i].key]));
});

test('the pace of a recording: 30 or 60 pictures a second, however uneven it was kept', () => {
  const at = (fps, n = 100, shake = 0) => Array.from({ length: n }, (_, i) => ({ at: ((i + (i % 3) * shake) / fps) * 1e6 }));
  assert.equal(READ.pace(at(30)), 30);
  assert.equal(READ.pace(at(28.4, 200, 0.2)), 30);
  assert.equal(READ.pace(at(57)), 60);
  assert.equal(READ.pace(at(24)), 24);
  assert.equal(READ.pace(at(12)), 30, 'a computer that could not keep up: nothing is lost by more');
  assert.equal(READ.pace([{ at: 0 }]), 30);
});

/* ── the arithmetic ── */
test('a project is brought into the clip: nothing outside it, nothing that is not offered', () => {
  const p = M.clean({ from: -5, to: 99, rate: 7, format: 'wide', fit: 'x', zoom: 9, x: -1, clip: 3, captions: Array(9).fill({ text: 'a\nb\nc\nd', font: 'Comic Sans', size: 4, color: 'red', from: 50, to: 60 }), parts: [{ from: 2, to: 4, rate: 0.5 }, { from: 3, to: 6, rate: 2 }, { from: 0, to: 0.01, rate: 9 }], music: { loop: 'cudza', path: 7 } }, 10);
  assert.deepEqual([p.from, p.to, p.rate, p.format, p.fit, p.zoom, p.x, p.clip, p.music, p.mark], [0, 10, 1, 'orig', 'fill', 3, 0, 1, null, true]);
  assert.equal(p.captions.length, 5);
  assert.deepEqual([p.captions[0].text, p.captions[0].font, p.captions[0].size, p.captions[0].color], ['a\nb\nc', 'mont', 0.2, '#ffffff']);
  assert.ok(p.captions[0].from >= 0 && p.captions[0].to <= 10 && p.captions[0].to > p.captions[0].from);
  assert.deepEqual(p.parts.map((x) => [x.from, x.to, x.rate]), [[0, 0.1, 0.5], [2, 4, 0.5], [4, 6, 2]], 'two parts never lie over each other');
  assert.deepEqual(M.clean(null, 3), M.fresh(3));
  assert.ok(M.untouched({}, 3) && !M.untouched({ mark: false }, 3));
  const music = M.clean({ music: { path: 'C:\\Muzyka\\x.mp3', name: 'x.mp3', volume: 5, start: -3 } }, 3).music;
  assert.deepEqual(music, { path: 'C:\\Muzyka\\x.mp3', name: 'x.mp3', volume: 1, start: 0, fade: 1.5 });
  assert.equal(M.clean({ from: 0.29, to: 0.3 }, 0.3).to, 0.3, 'a clip shorter than the shortest cut stays whole');
});

test('time: a cut and a slowed part, there and back', () => {
  const p = M.clean({ from: 2, to: 8, parts: [{ from: 4, to: 5, rate: 0.25 }] }, 10);
  const list = M.stretches(p);
  assert.deepEqual(list.map((x) => [x.from, x.to, x.rate, x.at, x.end]), [[2, 4, 1, 0, 2], [4, 5, 0.25, 2, 6], [5, 8, 1, 6, 9]]);
  assert.equal(M.total(list), 9);
  for (const [film, clip] of [[0, 2], [1, 3], [2, 4], [4, 4.5], [6, 5], [9, 8]]) {
    near(M.toClip(list, film), clip);
    near(M.toFilm(list, clip), film);
  }
  assert.equal(M.toClip(list, 99), 8);
  assert.equal(M.toFilm(list, 0), 0, 'before the cut: the beginning of the film');
  assert.deepEqual([M.rateAt(list, 3), M.rateAt(list, 4.5), M.rateAt(list, 7)], [1, 0.25, 1]);
  // the whole film faster, a part that sticks out of the cut only as far as it is in the film
  const fast = M.stretches(M.clean({ from: 1, to: 5, rate: 2, parts: [{ from: 0, to: 2, rate: 0.5 }] }, 10));
  assert.deepEqual(fast.map((x) => [x.from, x.to, x.rate]), [[1, 2, 0.5], [2, 5, 2]]);
  near(M.total(fast), 3.5);
  let last = -1;
  for (let t = 0; t <= 3.5; t += 0.01) {
    const s = M.toClip(fast, t);
    assert.ok(s >= last, 'the clip never runs backwards');
    last = s;
  }
});

test('the picture: as recorded, upright and square – filled, moved, or whole over a blurred copy', () => {
  assert.deepEqual(M.outSize('orig', 1920, 1080), { width: 1920, height: 1080 });
  assert.deepEqual(M.outSize('orig', 1921, 1055), { width: 1920, height: 1054 }, 'even numbers');
  assert.deepEqual(M.outSize('orig', 3840, 2160), { width: 2560, height: 1440 });
  assert.deepEqual(M.outSize('tall', 1920, 1080), { width: 1080, height: 1920 });
  assert.deepEqual(M.outSize('tall', 1280, 720), { width: 720, height: 1280 });
  assert.deepEqual(M.outSize('square', 1920, 1080), { width: 1080, height: 1080 });
  const p = (more) => M.clean({ format: 'tall', ...more }, 5);
  const f = M.frame(p({}), 1920, 1080, 1080, 1920);
  assert.deepEqual([f.from.y, f.from.h, f.from.x + f.from.w / 2, f.behind], [0, 1080, 960, null]);
  near(f.from.w, 607.5);
  assert.equal(M.frame(p({ x: 0 }), 1920, 1080, 1080, 1920).from.x, 0);
  near(M.frame(p({ x: 1 }), 1920, 1080, 1080, 1920).from.x, 1920 - 607.5);
  const near2 = M.frame(p({ zoom: 2 }), 1920, 1080, 1080, 1920).from;
  assert.deepEqual([near2.h, near2.y], [540, 270]);
  // never a pixel from outside the clip, whatever is asked
  for (const zoom of [1, 1.7, 3]) for (const x of [0, 0.3, 1]) for (const fit of ['fill', 'blur']) for (const [W, H] of [[1080, 1920], [1080, 1080], [1920, 1080]]) {
    const { from: a, to, behind } = M.frame({ ...p({ zoom, x, y: x }), fit }, 1920, 1080, W, H);
    for (const r of [a, behind].filter(Boolean)) assert.ok(r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= 1920 + 1e-6 && r.y + r.h <= 1080 + 1e-6);
    assert.ok(to.x >= -1e-6 && to.y >= -1e-6 && to.x + to.w <= W + 1e-6 && to.y + to.h <= H + 1e-6);
    near(a.w / a.h, to.w / to.h, 1e-6, 'nothing is squeezed');
  }
  const whole = M.frame(p({ fit: 'blur' }), 1920, 1080, 1080, 1920);
  assert.deepEqual(whole.from, { x: 0, y: 0, w: 1920, h: 1080 });
  assert.deepEqual([whole.to.w, whole.to.h, whole.to.y], [1080, 607.5, 656.25]);
  // the mouse: the picture goes with it, and stops at its edge
  const moved = M.pan(p({}), 1920, 1080, 1080, 1920, 0.5, 0.2);
  near(moved.x, 0.5 - (540 * (607.5 / 1080)) / (1920 - 607.5));
  assert.equal(moved.y, 0.5, 'up and down there is nothing to show');
  assert.equal(M.pan(p({}), 1920, 1080, 1080, 1920, 9, 0).x, 0);
});

test('a caption comes with a little jump and is gone when its time is over', () => {
  const c = M.clean({ captions: [{ text: 'HIT', from: 1, to: 3 }] }, 5).captions[0];
  assert.equal(M.captionAt(c, 0.99), null);
  assert.equal(M.captionAt(c, 3), null);
  assert.equal(M.captionAt({ ...c, text: '  ' }, 2), null);
  assert.deepEqual(M.captionAt(c, 2), { alpha: 1, scale: 1 });
  assert.ok(M.captionAt(c, 1.02).scale < 0.9 && Math.max(...Array.from({ length: 20 }, (_, i) => M.captionAt(c, 1 + i / 100).scale)) > 1, 'a little too far, then back');
  assert.deepEqual(M.captionAt({ ...c, pop: false }, 1), { alpha: 1, scale: 1 });
  assert.deepEqual(M.rows([{ from: 0, to: 2 }, { from: 1, to: 3 }, { from: 2, to: 4 }]), [0, 1, 0]);
});

test('the sound: the cut, the slow part, the music with its start and its end, never over the top', () => {
  const rate = 1000;
  const clip = { rate, start: 0, left: Float32Array.from({ length: 10_000 }, (_, i) => i / 20_000), right: Float32Array.from({ length: 10_000 }, (_, i) => -i / 20_000) };
  const p = M.clean({ from: 2, to: 6, parts: [{ from: 3, to: 4, rate: 0.5 }] }, 10);
  const list = M.stretches(p);
  const make = (project, music = null, first = 0, n = 6000) => {
    const [left, right] = [new Float32Array(n), new Float32Array(n)];
    M.mix({ list, project, clip, music, rate, first, n, left, right });
    return { left, right };
  };
  const a = make(p);
  for (const [t, s] of [[0, 2], [0.5, 2.5], [1, 3], [2, 3.5], [3, 4], [4.9, 5.9]]) {
    near(a.left[t * rate], s / 20, 1e-3, `film ${t} s = clip ${s} s`);
    near(a.right[t * rate], -s / 20, 1e-3);
  }
  assert.equal(a.left[5001], 0, 'after the film: nothing');
  assert.deepEqual([...make(p, null, 3000, 500).left], [...a.left.subarray(3000, 3500)], 'made in pieces it is the same');
  // a recording whose sound began half a second later
  near((() => { const l = new Float32Array(1); M.mix({ list, project: p, clip: { ...clip, start: 0.5 }, music: null, rate, first: 1000, n: 1, left: l, right: new Float32Array(1) }); return l[0]; })(), 2.5 / 20, 1e-3);
  const music = { rate, loops: true, left: new Float32Array(700).fill(0.5), right: new Float32Array(700).fill(0.5) };
  const withMusic = M.clean({ ...p, clip: 0, music: { loop: 'neon', volume: 1, fade: 2, start: 0.3 } }, 10);
  const b = make(withMusic, music);
  assert.ok(b.left[0] < 0.01 && b.left[100] === 0.5, 'no click at the start');
  near(b.left[4000], 0.25, 1e-3, 'half way through the fade');
  assert.ok(b.left[4999] < 0.001);
  const own = { rate, loops: false, left: new Float32Array(1000).fill(0.5), right: new Float32Array(1000).fill(0.5) };
  assert.equal(make({ ...withMusic, music: { ...withMusic.music, start: 0 } }, own).left[2000], 0, 'a file of the player ends when it ends');
  assert.ok(M.soft(3) <= 1 && M.soft(-3) >= -1 && M.soft(0.5) === 0.5);
  assert.deepEqual([...M.peaks(Float32Array.from([0, 0.5, -1, 0.2]), 2)].map((v) => Math.round(v * 10) / 10), [0.5, 1]);
});

/* ── the disk ── */
function folder() {
  const root = tmpDir('montaz');
  const dir = path.join(root, 'Hammer Klipy');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'Hammer 2026-12-30 18.04.12.mp4'), Buffer.from('0123456789'));
  return { dir, root, projects: path.join(root, 'clip-projects'), file: 'Hammer 2026-12-30 18.04.12.mp4' };
}

test('the finished film: beside the clip, whole or not at all, never over anything', async () => {
  const { dir, projects, file } = folder();
  const edit = createClipEdit({ folder: () => dir, dir: projects });
  const a = await edit.start(file);
  assert.equal(a.name, 'Hammer 2026-12-30 18.04.12 (montaż).mp4');
  await Promise.all([edit.write(a.token, Buffer.from('abc')), edit.write(a.token, Buffer.from('def'))]);
  assert.equal(fs.existsSync(path.join(dir, a.name)), false, 'not before it is whole');
  const made = await edit.done(a.token);
  assert.deepEqual([made.file, made.size, fs.readFileSync(path.join(dir, a.name), 'utf8')], [a.name, 6, 'abcdef']);
  assert.match(made.url, /^file:\/\/.*monta%C5%BC/);
  const b = await edit.start(file);
  assert.equal(b.name, 'Hammer 2026-12-30 18.04.12 (montaż 2).mp4');
  assert.equal(await edit.cancel(b.token), true);
  assert.deepEqual(fs.readdirSync(dir).sort(), [a.name, file].sort(), 'given up: nothing stays');
  await assert.rejects(edit.write(b.token, Buffer.from('x')), /już się skończył/);
  assert.equal(montageName(dir, a.name), 'Hammer 2026-12-30 18.04.12 (montaż 2).mp4', 'a montage of a montage');
  assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), '0123456789', 'the clip is as it was');
  // left behind by a launcher that was closed in the middle: gone after an hour, ours of this moment stays
  const old = path.join(dir, 'Stary (montaż).mp4.part');
  fs.writeFileSync(old, 'x');
  fs.utimesSync(old, new Date(Date.now() - 2 * 3600e3), new Date(Date.now() - 2 * 3600e3));
  const next = createClipEdit({ folder: () => dir, dir: projects });
  const c = await next.start(file);
  assert.equal(fs.existsSync(old), false);
  assert.ok(fs.existsSync(path.join(dir, `${c.name}.part`)));
  await next.cancelAll();
  assert.equal(fs.existsSync(path.join(dir, `${c.name}.part`)), false);
});

test('a clip is read by pieces, only clips, only from the folder; what was done to it is kept for that very film', async () => {
  const { dir, projects, file, root } = folder();
  const edit = createClipEdit({ folder: () => dir, dir: projects });
  assert.deepEqual(edit.open(file), { file, size: 10, project: null });
  assert.equal(Buffer.from(await edit.read(file, 3, 4)).toString(), '3456');
  assert.equal(Buffer.from(await edit.read(file, 8, 100)).toString(), '89', 'the end of the file');
  await assert.rejects(edit.read(file, -1, 5), /Nieprawidłowy/);
  await assert.rejects(edit.read(file, 0, 1e9), /Nieprawidłowy/);
  await assert.rejects(edit.read('../sekret.mp4', 0, 5), /Nieprawidłowy plik/);
  edit.save(file, { v: 1, from: 2 });
  assert.deepEqual(edit.open(file).project, { v: 1, from: 2 });
  assert.throws(() => edit.save(file, { x: 'a'.repeat(70_000) }), /za duży/);
  fs.writeFileSync(path.join(dir, file), 'inny film pod tą samą nazwą');
  assert.equal(edit.open(file).project, null);
  edit.save(file, { v: 1 });
  edit.save(file, null);
  assert.deepEqual(fs.readdirSync(projects), []);
  edit.save(file, { v: 1 });
  edit.forget(file);
  assert.deepEqual(fs.readdirSync(projects), []);
  // the music: our loops, and a sound file – never any other file of the computer
  for (const loop of LOOPS) {
    const got = await edit.music({ loop });
    assert.equal(Buffer.from(got.bytes.subarray(0, 4)).toString(), 'OggS', loop);
  }
  const song = path.join(root, 'moja.mp3');
  fs.writeFileSync(song, 'ID3');
  assert.deepEqual([(await edit.music({ path: song })).name, (await edit.music({ path: song })).bytes.length], ['moja.mp3', 3]);
  await assert.rejects(edit.music({ path: path.join(dir, file) }), /nie jest plik z muzyką/);
  await assert.rejects(edit.music({ path: 'moja.mp3' }), /nie jest plik z muzyką/);
  fs.rmSync(song);
  await assert.rejects(edit.music({ path: song }), /Nie ma już pliku „moja\.mp3”/);
  assert.deepEqual(await createClipEdit({ folder: () => dir, dir: projects, pickFile: async () => song }).pickMusic(), { path: song, name: 'moja.mp3' });
});

test('the calls of the window and what the page and the disk know about our loops are the same', () => {
  const channels = [];
  registerClipEdit((name) => channels.push(name), () => null);
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');
  for (const c of channels) assert.ok(preload.includes(`'${c}'`), c);
  assert.deepEqual(M.LOOPS, LOOPS);
  const lengths = /LOOP_SECONDS = \{(.+)\}/.exec(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'clipexport.js'), 'utf8'))[1];
  assert.deepEqual([...lengths.matchAll(/(\w+): \d/g)].map((m) => m[1]), LOOPS);
});
