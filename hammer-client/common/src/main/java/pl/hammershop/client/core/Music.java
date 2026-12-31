package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;

/**
 * „Co teraz gra”: the song that plays on the player's computer. The launcher reads it from Windows
 * (hammer-launcher/src/main/nowplaying.js) and only does so while we ask for it – two small files in the config folder:
 *
 * <pre>
 *   hammerclient-music.json       we write      { want, lyrics, at, mix?, order? { id, do, to? | by? } }
 *   hammerclient-nowplaying.json  the launcher  { v, status, app, title, artist, album, durationMs, positionMs, at,
 *                                                 playing, cover, lyrics: { state, lines: [{ t, text }] },
 *                                                 controls, volume?, done? { id, ok, reason } }
 * </pre>
 *
 * The file is read on a thread of our own, at most twice a second. Between two writings the time runs on here
 * ({@link Clock}), so the words glide with the song; a file nobody has written for a while means the launcher is gone.
 * Nothing about the song goes to the Minecraft server, into the chat or to our website.
 *
 * <p>The next song, the one before, play / pause and how loud that player is ({@link #press}, {@link #setVolume}): an order in our
 * file, which the launcher hands to the player through Windows – only when the player pressed a key or a button.
 */
public final class Music {
    public static final String REQUEST = "hammerclient-music.json";
    public static final String ANSWER = "hammerclient-nowplaying.json";
    private static final Pattern COVER = Pattern.compile("hammerclient-cover-[0-9a-f]{8}\\.png");
    /** The launcher writes every five seconds while a song is there – silent for this long, it is closed. */
    static final long STALE_MS = 25_000;
    static final int LOOK_EVERY = 10; // ticks – half a second
    private static final int WISH_EVERY = 100; // ticks – 5 s: the wish is written again when its file went missing
    private static final long MAX_FILE = 512 * 1024, MAX_COVER = 1024 * 1024;
    static final int MAX_LINES = 400;

    /** One line of the words: when it starts (ms into the song) and its text ("" – a break, only music). */
    public record Line(long t, String text) {
    }

    /** What the launcher says: OK (a song or silence), or why there can be none. */
    public enum Status {
        /** No answer: the game was not started by a launcher that can do this, or it was closed. */
        SILENT,
        OK,
        /** „Muzyka w grze” is off in the launcher. */
        OFF,
        /** Not Windows, or Windows does not say. */
        UNSUPPORTED
    }

    /** A song: it stays the same object for as long as it plays; its cover and words come a moment later. */
    public static final class Song {
        public final String title;
        public final String artist;
        public final String album;
        public final String app;
        /** 0 = the player does not say (then there is no position either). */
        public volatile long durationMs;
        /** Never null: a drawn picture until (or in case) the player gives none. */
        public volatile CoverArt cover;
        /** Empty unless there are words with times. */
        public volatile List<Line> lines = List.of();
        /** The words are being looked for. */
        public volatile boolean searching;
        volatile String coverFile = "";
        volatile int linesHash;

        public Song(String title, String artist, String album, String app, long durationMs, CoverArt cover) {
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.app = app;
            this.durationMs = durationMs;
            this.cover = cover;
        }

        boolean same(String t, String a, String al, String player) {
            return title.equals(t) && artist.equals(a) && album.equals(al) && app.equals(player);
        }

        /** The line sung at `ms` (−1: before the first one). */
        public int lineAt(double ms) {
            List<Line> l = lines;
            int low = 0, high = l.size() - 1, found = -1;
            while (low <= high) {
                int mid = (low + high) >>> 1;
                if (l.get(mid).t() <= ms) {
                    found = mid;
                    low = mid + 1;
                } else high = mid - 1;
            }
            return found;
        }
    }

    /**
     * The song's time between two answers of the launcher: it runs on by itself, small differences are eased away
     * (nobody sees them), a jump of the player – a seek – is followed at once.
     */
    static final class Clock {
        static final double JUMP_MS = 1200, EASE_MS = 450;
        private double base;
        private long at;
        private boolean playing;
        private double off; // what is still to be eased away, at the moment `offAt`
        private long offAt;

        void set(double position, long when, boolean plays, long now, boolean fresh) {
            double before = at(now);
            base = position;
            at = when;
            playing = plays;
            off = 0;
            double jump = before - at(now);
            if (!fresh && Math.abs(jump) < JUMP_MS) {
                off = jump;
                offAt = now;
            }
        }

        double at(long now) {
            double p = base + (playing ? Math.max(0, now - at) : 0);
            return Math.max(0, off == 0 ? p : p + off * Math.exp(-Math.max(0, now - offAt) / EASE_MS));
        }
    }

    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "Hammer Client Music");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        return t;
    });
    /** Tests: everything at once on the calling thread. */
    public static boolean direct;
    /** The time (ms); tests set their own. */
    public static LongSupplier time = System::currentTimeMillis;

    private static final Clock CLOCK = new Clock();
    private static final AtomicBoolean looking = new AtomicBoolean();
    private static volatile Song song;
    private static volatile Status status = Status.SILENT;
    private static volatile boolean playing;
    private static volatile long heardAt;
    private static long modified = Long.MIN_VALUE; // the reader's own
    private static long began; // when this game started to ask – an answer from before is not for us
    private static boolean want;
    private static boolean wantWords;
    private static boolean wished; // the wish was written at least once in this game
    private static int ticks;

    // ── the buttons ──
    /** What the player pressed last, and when – the card on the HUD shows it for a moment. */
    private static volatile String pressed = "";
    private static volatile long pressedAt;
    private static volatile boolean controls; // this launcher can do it
    private static volatile int volume = -1; // 0–100, -1: not known (or this player has none)
    private static long volumeSetAt;
    private static boolean mix; // a volume slider is on the screen
    private static JsonObject order;
    private static volatile long orderId;
    private static volatile String refused = "";
    private static int holding;
    static final int STEP = 5;

    private Music() {
    }

    /** Work away from the render thread: reading, picking colours, painting covers in the size they are drawn in. */
    public static void work(Runnable job) {
        if (direct) job.run();
        else WORKER.execute(() -> {
            try {
                job.run();
            } catch (RuntimeException e) {
                Log.warn("Co teraz gra", e);
            }
        });
    }

    // ───────────── every tick ─────────────

    /** @param card  the module „Co teraz gra” is shown, @param words the module „Tekst piosenki” is */
    public static void tick(Platform p, boolean card, boolean words) {
        boolean wants = card || words;
        ticks++;
        if (wants != want || words != wantWords || (wants && ticks % WISH_EVERY == 0)) {
            boolean changed = wants != want || words != wantWords;
            want = wants;
            wantWords = words;
            if (changed && wants && began == 0) began = time.getAsLong();
            // nothing was ever asked for: a player who has both switched off gets no file at all
            if (wants || wished) wish(p.configDir(), wants, words, changed);
            if (changed && !wants) forget();
        }
        if (want && ticks % LOOK_EVERY == 0 && looking.compareAndSet(false, true)) {
            Path dir = p.configDir();
            work(() -> {
                try {
                    look(dir);
                } finally {
                    looking.set(false);
                }
            });
        }
    }

    private static void wish(Path dir, boolean wants, boolean words, boolean changed) {
        wished = true;
        long now = time.getAsLong();
        work(() -> {
            Path file = dir.resolve(REQUEST);
            if (!changed && Files.isRegularFile(file)) return;
            JsonObject o = new JsonObject();
            o.addProperty("want", wants);
            o.addProperty("lyrics", words);
            o.addProperty("at", now);
            if (mix) o.addProperty("mix", true);
            JsonObject pressedNow = order;
            if (pressedNow != null) o.add("order", pressedNow);
            try {
                Files.createDirectories(dir);
                Files.write(file, o.toString().getBytes(StandardCharsets.UTF_8));
            } catch (Exception e) {
                Log.warn("Co teraz gra: nie udało się poprosić launchera o piosenkę", e);
            }
        });
    }

    private static void forget() {
        song = null;
        status = Status.SILENT;
        playing = false;
        modified = Long.MIN_VALUE;
        heardAt = 0;
    }

    // ───────────── reading (our own thread) ─────────────

    static void look(Path dir) {
        Path file = dir.resolve(ANSWER);
        try {
            if (!Files.isRegularFile(file)) {
                if (modified != Long.MIN_VALUE) forget();
                return;
            }
            long m = Files.getLastModifiedTime(file).toMillis();
            if (m == modified || Files.size(file) > MAX_FILE) return;
            JsonElement root = Json.parse(new String(Files.readAllBytes(file), StandardCharsets.UTF_8));
            if (root instanceof JsonObject o) take(o, dir);
            modified = m;
        } catch (Exception e) {
            // half-written or held by the launcher: the next look reads it
        }
    }

    private static String str(JsonObject o, String key, int max) {
        JsonElement e = o.get(key);
        if (e == null || !e.isJsonPrimitive()) return "";
        String s = e.getAsString();
        // "§" would be a colour code of the game's font
        s = s.replace('§', ' ').trim();
        return s.length() > max ? s.substring(0, max) : s;
    }

    private static long num(JsonObject o, String key) {
        JsonElement e = o.get(key);
        try {
            return e == null || !e.isJsonPrimitive() ? 0 : Math.max(0, e.getAsLong());
        } catch (NumberFormatException x) {
            return 0;
        }
    }

    private static boolean yes(JsonObject o, String key) {
        JsonElement e = o.get(key);
        return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean() && e.getAsBoolean();
    }

    static void take(JsonObject o, Path dir) {
        long now = time.getAsLong(), at = num(o, "at");
        if (at < began - 5000) return; // left behind by an earlier game
        heardAt = Math.min(at, now);
        String s = str(o, "status", 20);
        status = s.equals("off") ? Status.OFF : s.equals("unsupported") ? Status.UNSUPPORTED : Status.OK;
        String title = str(o, "title", 200);
        if (status != Status.OK || title.isEmpty()) {
            song = null;
            playing = false;
            return;
        }
        controls = yes(o, "controls");
        if (now - volumeSetAt > 900 || volume < 0) volume = o.has("volume") ? (int) Math.min(100, num(o, "volume")) : -1; // (a slider that is being moved stays where the hand is)
        if (o.get("done") instanceof JsonObject done && orderId != 0 && num(done, "id") == orderId) {
            orderId = 0;
            if (!yes(done, "ok")) refused = str(done, "reason", 20);
        }
        String artist = str(o, "artist", 200), album = str(o, "album", 200), app = str(o, "app", 40);
        Song was = song;
        boolean fresh = was == null || !was.same(title, artist, album, app);
        Song next = fresh ? new Song(title, artist, album, app, 0, CoverArt.plain(title + artist)) : was;
        next.durationMs = num(o, "durationMs");
        String cover = str(o, "cover", 60);
        if (!cover.equals(next.coverFile) && COVER.matcher(cover).matches()) {
            CoverArt art = cover(dir.resolve(cover), cover);
            if (art != null) {
                next.cover = art;
                next.coverFile = cover;
            }
        }
        words(next, o.get("lyrics"));
        boolean plays = yes(o, "playing");
        synchronized (CLOCK) {
            CLOCK.set(num(o, "positionMs"), heardAt, plays, now, fresh);
        }
        playing = plays;
        song = next;
    }

    private static CoverArt cover(Path file, String key) {
        try {
            if (Files.size(file) > MAX_COVER) return null;
            MiniPng.Picture p = MiniPng.read(Files.readAllBytes(file), 512);
            return p == null || p.width() != p.height() || p.width() < 16 ? null : CoverArt.of(key, p.argb(), p.width());
        } catch (Exception e) {
            return null; // the next answer names it again
        }
    }

    private static void words(Song song, JsonElement e) {
        if (!(e instanceof JsonObject o)) return;
        song.searching = str(o, "state", 20).equals("loading");
        if (!(o.get("lines") instanceof JsonArray a)) return;
        int hash = a.hashCode();
        if (hash == song.linesHash && song.lines.size() == Math.min(a.size(), MAX_LINES)) return;
        List<Line> out = new ArrayList<>();
        long last = -1;
        for (JsonElement el : a) {
            if (out.size() >= MAX_LINES || !(el instanceof JsonObject l)) break;
            long t = num(l, "t");
            if (t < last) continue;
            last = t;
            out.add(new Line(t, str(l, "text", 160)));
        }
        song.lines = List.copyOf(out);
        song.linesHash = hash;
    }

    // ───────────── the buttons ─────────────

    /** „toggle”, „next” or „previous”: pressed in the game, done by the player on the computer. */
    public static void press(Platform p, String what) {
        if (!ready(p)) return;
        if (what.equals("toggle")) playing = !playing; // (at once on the card; the launcher says how it really is a moment later)
        send(p, what, -1, 0);
    }

    /** How loud the song's player is, 0–100 – as in Windows' own volume mixer; the game stays as loud as it is. */
    public static void setVolume(Platform p, int to) {
        if (!ready(p)) return;
        to = Math.max(0, Math.min(100, to));
        volumeSetAt = time.getAsLong();
        if (to == volume && pressed.equals("volume") && volumeSetAt - pressedAt < 200) return;
        volume = to;
        send(p, "volume", to, 0);
    }

    /** Louder or quieter by so much: the launcher knows from where. */
    private static void louder(Platform p, int by) {
        if (!ready(p)) return;
        volumeSetAt = time.getAsLong();
        if (volume >= 0) volume = Math.max(0, Math.min(100, volume + by));
        send(p, "volume", -1, by);
    }

    /** There is a song to steer; else a word over the hotbar why not. */
    private static boolean ready(Platform p) {
        String why = song() == null ? "music.press.nothing" : !controls ? "music.press.launcher" : null;
        if (why != null) p.actionBar(Lang.t(why));
        return why == null;
    }

    private static void send(Platform p, String what, int to, int by) {
        long now = time.getAsLong();
        pressed = what;
        pressedAt = now;
        orderId = Math.max(now, orderId + 1);
        JsonObject o = new JsonObject();
        o.addProperty("id", orderId);
        o.addProperty("do", what);
        if (to >= 0) o.addProperty("to", to);
        if (by != 0) o.addProperty("by", by);
        order = o;
        wish(p.configDir(), want, wantWords, true);
    }

    /** The keys (Keys.MUSIC_…), while the module is on and nothing is open over the game. */
    public static void keys(Platform p) {
        if (p.keyPressed(Keys.MUSIC_PLAY.id)) press(p, "toggle");
        if (p.keyPressed(Keys.MUSIC_NEXT.id)) press(p, "next");
        if (p.keyPressed(Keys.MUSIC_PREVIOUS.id)) press(p, "previous");
        boolean up = p.keyPressed(Keys.MUSIC_LOUDER.id), down = p.keyPressed(Keys.MUSIC_QUIETER.id);
        boolean held = p.keyHeld(Keys.MUSIC_LOUDER.id) || p.keyHeld(Keys.MUSIC_QUIETER.id);
        holding = held ? holding + 1 : 0;
        if (holding > 8 && holding % 3 == 0 && song() != null) {
            up |= p.keyHeld(Keys.MUSIC_LOUDER.id);
            down |= p.keyHeld(Keys.MUSIC_QUIETER.id);
        }
        if (up != down) louder(p, up ? STEP : -STEP);
        if (!refused.isEmpty()) {
            p.actionBar(Lang.t(refused.equals("refused") ? pressed.equals("volume") ? "music.press.no_volume" : "music.press.refused" : "music.press.failed"));
            refused = "";
        }
    }

    /** A volume slider is (not) on the screen now: the launcher then follows Windows' mixer. */
    public static void mix(Platform p, boolean on) {
        if (mix == on) return;
        mix = on;
        if (want) wish(p.configDir(), true, wantWords, true);
    }

    public static boolean controls() {
        return controls;
    }

    /** 0–100, or -1 while nobody knows. */
    public static int volume() {
        return volume;
    }

    /** What was pressed in the last `ms` milliseconds („toggle”, „next”, „previous”, „volume”), or „”. */
    public static String pressed(long ms) {
        return time.getAsLong() - pressedAt < ms ? pressed : "";
    }

    /** How long ago that was, in ms. */
    public static long pressedAgo() {
        return time.getAsLong() - pressedAt;
    }

    // ───────────── for the HUD ─────────────

    public static Status status() {
        return status == Status.OK && song != null && time.getAsLong() - heardAt > STALE_MS ? Status.SILENT : status;
    }

    /** The song on the computer now (playing or paused), or null. */
    public static Song song() {
        Song s = song;
        return s == null || time.getAsLong() - heardAt > STALE_MS ? null : s;
    }

    public static boolean playing() {
        return playing;
    }

    /** Where the song is, in ms – smooth from frame to frame. */
    public static double position() {
        Song s = song;
        synchronized (CLOCK) {
            double p = CLOCK.at(time.getAsLong());
            return s != null && s.durationMs > 0 ? Math.min(p, s.durationMs) : p;
        }
    }

    // ───────────── the sample song (HUD editor, settings) ─────────────

    private static Song sample;
    static final long SAMPLE_MS = 204_000, SAMPLE_FROM = 41_000, SAMPLE_LOOP = 37_000;

    /** A made-up song, so the editor and the settings have something to show. */
    public static Song sample() {
        String title = Lang.t("music.sample.title");
        if (sample != null && sample.title.equals(title)) return sample; // (else the language was changed)
        Song s = new Song(title, "Hammer Beats", "Kuźnia", "Spotify", SAMPLE_MS, CoverArt.neonNight());
        List<Line> lines = new ArrayList<>();
        long[] at = {34_000, 41_000, 45_200, 49_600, 54_000, 58_200, 62_600, 67_000, 71_400, 78_000};
        for (int i = 0; i < at.length; i++) lines.add(new Line(at[i], i == 0 ? "" : i == at.length - 1 ? "" : Lang.t("music.sample." + i)));
        s.lines = List.copyOf(lines);
        return sample = s;
    }

    /** The sample runs in a loop of its best half minute. */
    public static double samplePosition() {
        return SAMPLE_FROM + time.getAsLong() % SAMPLE_LOOP;
    }

    /** Tests (and another language): forget everything. */
    public static void reset() {
        forget();
        want = false;
        wantWords = false;
        wished = false;
        began = 0;
        ticks = 0;
        sample = null;
        pressed = refused = "";
        pressedAt = orderId = volumeSetAt = 0;
        controls = mix = false;
        volume = -1;
        order = null;
        holding = 0;
        synchronized (CLOCK) {
            CLOCK.set(0, 0, false, 0, true);
        }
    }

    /** Tests: as if this launcher could steer the player. */
    public static void put(boolean can, int loud) {
        controls = can;
        volume = loud;
    }

    /** Tests: put a song in as if the launcher had said it. */
    public static void put(Song s, double position, boolean plays) {
        long now = time.getAsLong();
        status = Status.OK;
        heardAt = now;
        boolean fresh = song != s;
        song = s;
        playing = plays;
        synchronized (CLOCK) {
            CLOCK.set(position, now, plays, now, fresh);
        }
    }
}
