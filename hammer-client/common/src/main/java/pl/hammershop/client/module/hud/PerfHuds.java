package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.TextHud;
import pl.hammershop.client.module.feature.Perf;
import pl.hammershop.client.ui.Draw;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** HUD modules of the big update: frame statistics, a ping graph, picked-up items, elytra flight, server lag, packs. */
public final class PerfHuds {
    private PerfHuds() {
    }

    /** „Statystyki FPS”: the average, the worst 1 % and the frame time of the last seconds, and what the limits left out. */
    public static final class Stats extends TextHud {
        private static final int FRAMES = 600;

        private final Setting.Bool avg = bool("stats_avg", true);
        private final Setting.Bool low = bool("stats_low", true);
        private final Setting.Bool frame = bool("stats_frame", true);
        private final Setting.Bool hidden = bool("stats_hidden", true);

        private final float[] ms = new float[FRAMES];
        private int count;
        private int next;
        private long last;
        private long computedAt;
        private float avgFps;
        private float lowFps;
        private float frameMs;

        public Stats() {
            super("perfstats", "chip", Category.PERFORMANCE, false, Anchor.TOP_LEFT);
            order = 6;
        }

        /** Once for every frame of the game (the HUD is drawn less often); a gap – a loading screen – is not a frame. */
        public void frame() {
            long now = System.nanoTime();
            if (last != 0 && now - last < 1_000_000_000L) frame((now - last) / 1e6f);
            last = now;
        }

        /** One frame took this long. */
        public void frame(float millis) {
            ms[next] = millis;
            next = (next + 1) % FRAMES;
            if (count < FRAMES) count++;
        }

        /** Works the numbers out from the frames kept: {average FPS, FPS of the slowest 1 %, mean frame time in ms}. */
        public float[] compute() {
            if (count == 0) return new float[] {avgFps = 0, lowFps = 0, frameMs = 0};
            float[] sorted = Arrays.copyOf(ms, count);
            Arrays.sort(sorted);
            double sum = 0;
            for (float v : sorted) sum += v;
            frameMs = (float) (sum / count);
            avgFps = frameMs > 0 ? 1000f / frameMs : 0;
            int worst = Math.max(1, count / 100);
            double slow = 0;
            for (int i = count - worst; i < count; i++) slow += sorted[i];
            lowFps = slow > 0 ? (float) (1000.0 * worst / slow) : 0;
            return new float[] {avgFps, lowFps, frameMs};
        }

        public void clear() {
            count = 0;
            next = 0;
            last = 0;
        }

        @Override
        protected void lines(Game g, boolean editor, List<String[]> out) {
            long now = System.nanoTime();
            if (now - computedAt > 500_000_000L) {
                compute();
                computedAt = now;
            }
            boolean sample = editor && count < 30;
            if (avg.on()) out.add(line(Lang.t("hud.stats_avg"), Math.round(sample ? 144 : avgFps) + " FPS"));
            if (low.on()) out.add(line(Lang.t("hud.stats_low"), Math.round(sample ? 97 : lowFps) + " FPS"));
            if (frame.on()) out.add(line(Lang.t("hud.stats_frame"), Fmt.num(sample ? 6.9 : frameMs, 1) + " ms"));
            var guard = pl.hammershop.client.module.Modules.fpsGuard;
            if (guard != null && guard.steps() > 0) out.add(line(Lang.t("hud.stats_guard"), Lang.t("hud.stats_guard_step", guard.steps(), pl.hammershop.client.core.FpsGuard.STEPS)));
            if (hidden.on()) {
                int e = sample ? 12 : Perf.hiddenEntities();
                int b = sample ? 3 : Perf.hiddenBlocks();
                if (e > 0) out.add(line(Lang.t("hud.stats_entities"), String.valueOf(e)));
                if (b > 0) out.add(line(Lang.t("hud.stats_blocks"), String.valueOf(b)));
            }
        }
    }

    /** „Wykres pingu”: your own ping of the last minute as a graph – a spike is easy to spot. */
    public static final class PingGraph extends HudModule {
        private static final int SAMPLES = 40;
        private static final int BAR = 3;

        private final Setting.Bool background = bool("background", true);
        private final Setting.Color backgroundColor = color("background_color", 0x70000000, false);
        private final Setting.Bool highest = bool("ping_highest", true);

        private final int[] samples = new int[SAMPLES];
        private int count;
        private int next;
        private long sampledAt;
        /** Since when the list says 0 ms (0 = it does not). */
        private long zeroAt;
        /** The list says 0 until the first real answer, which servers send every 15–30 s; a server in the same house stays at 0. */
        static final long ZERO_MS = 35_000;

        public PingGraph() {
            super("pinggraph", "pulse", false, Anchor.BOTTOM_LEFT);
            order = 6;
        }

        public void add(int ping) {
            samples[next] = ping;
            next = (next + 1) % SAMPLES;
            if (count < SAMPLES) count++;
        }

        private int at(int i) {
            return samples[Math.floorMod(next - count + i, SAMPLES)];
        }

        /** Whether `ping` is a measured one: 0 ms counts once it stayed longer than the wait for the first answer. */
        boolean known(int ping, long now) {
            if (ping != 0) {
                zeroAt = 0;
                return ping > 0;
            }
            if (zeroAt == 0) zeroAt = now;
            return now - zeroAt >= ZERO_MS;
        }

        static int tint(int ping) {
            return ping < 80 ? 0xFF51CF66 : ping < 160 ? 0xFFFFD43B : 0xFFFF6B6B;
        }

        @Override
        protected void draw(HudCanvas c) {
            int ping = c.game.ping();
            long now = System.currentTimeMillis();
            boolean known = known(ping, now);
            if (known && now - sampledAt >= 1500) {
                add(ping);
                sampledAt = now;
            }
            if (!known && !c.editor) {
                count = 0; // singleplayer, or the list has no ping yet
                return;
            }
            boolean sample = count < 2 && c.editor;
            int n = sample ? SAMPLES : count;
            boolean glass = c.glass();
            float pad = glass && background.on() ? 8 : 4;
            float w = SAMPLES * BAR + 2 * pad;
            float h = glass ? 44 : 38;
            if (background.on()) c.plate(w, h, backgroundColor.get());
            int max = 1;
            int lastPing = ping;
            int[] shown = new int[n];
            for (int i = 0; i < n; i++) {
                shown[i] = sample ? 28 + (int) (14 * Math.sin(i * 0.5)) + (i % 17 == 11 ? 150 : 0) : at(i);
                max = Math.max(max, shown[i]);
            }
            if (n > 0) lastPing = shown[n - 1];
            float ty = glass ? 6 : 3;
            c.text("Ping " + lastPing + " ms", pad, ty, 0xFFFFFFFF, true);
            if (highest.on() && n > 0) {
                String top = "max " + max;
                c.text(top, w - pad - c.textWidth(top), ty, glass ? 0xCCFFF0E0 : 0xFFC8C8C8, true);
            }
            float gy = glass ? 18 : 14;
            float gh = h - gy - (glass ? 7 : 4);
            float scale = Math.max(100f, max * 1.1f);
            for (int i = 0; i < n; i++) {
                float bar = Math.max(1f, Math.round(gh * Math.min(1f, shown[i] / scale)));
                float bx = pad + (SAMPLES - n + i) * BAR;
                if (glass) c.d.gradient(bx, gy + gh - bar, BAR, bar, tint(shown[i]), Draw.alpha(tint(shown[i]), 0.30f));
                else c.d.fill(bx, gy + gh - bar, BAR, bar, tint(shown[i]));
            }
            c.size(w, h);
        }
    }

    /** „Podniesione przedmioty”: what you have just picked up from the ground, as short lines that fade. */
    public static final class Pickups extends HudModule {
        /** A pick-up and the change of the inventory it causes arrive this close to each other. */
        private static final long NEAR = 900;

        private final Setting.Slider seconds = slider("pickup_time", 4f, 2f, 10f, 1f, " s");
        private final Setting.Slider max = slider("pickup_max", 5f, 2f, 8f, 1f, "");
        private final Setting.Bool background = bool("background", true);
        private final Setting.Color textColor = color("text_color", 0xFFFFFFFF, true);

        /** One line: what, how many, when it was last topped up. */
        public static final class Entry {
            public final String id;
            public final String name;
            public int amount;
            public long at;

            Entry(String id, String name, int amount, long at) {
                this.id = id;
                this.name = name;
                this.amount = amount;
                this.at = at;
            }
        }

        private final List<Entry> entries = new ArrayList<>();
        private final List<Entry> waiting = new ArrayList<>();
        private Map<String, int[]> before;
        private final Map<String, String> names = new LinkedHashMap<>();
        private long pickedAt;

        public Pickups() {
            super("pickups", "items", false, Anchor.BOTTOM_RIGHT);
            order = 6;
        }

        /** The game says the player has picked something up from the ground (the inventory changes around that moment). */
        public void picked(long now) {
            pickedAt = now;
        }

        /** Once a tick: compares the inventory with the tick before; only a growth right at a pick-up becomes a line. */
        public void watch(List<Game.Item> inventory, long now) {
            Map<String, int[]> have = new LinkedHashMap<>();
            for (Game.Item it : inventory) {
                if (it == null || it.empty()) continue;
                have.computeIfAbsent(it.id(), k -> new int[1])[0] += it.count();
                names.put(it.id(), it.name());
            }
            if (before != null) {
                for (Map.Entry<String, int[]> e : have.entrySet()) {
                    int[] was = before.get(e.getKey());
                    int more = e.getValue()[0] - (was == null ? 0 : was[0]);
                    if (more > 0) waiting.add(new Entry(e.getKey(), names.get(e.getKey()), more, now));
                }
            }
            before = have;
            // a growth with a pick-up close to it (before or after) is shown; one without (a chest, crafting) is dropped
            for (int i = waiting.size() - 1; i >= 0; i--) {
                Entry w = waiting.get(i);
                if (Math.abs(w.at - pickedAt) <= NEAR) {
                    waiting.remove(i);
                    show(w, now);
                } else if (now - w.at > NEAR) waiting.remove(i);
            }
            long keep = Math.round(seconds.value() * 1000);
            entries.removeIf(e -> now - e.at > keep);
        }

        private void show(Entry w, long now) {
            for (Entry e : entries) {
                if (e.id.equals(w.id)) {
                    e.amount += w.amount;
                    e.at = now;
                    return;
                }
            }
            entries.add(new Entry(w.id, w.name, w.amount, now));
            int limit = Math.round(max.value());
            while (entries.size() > limit) entries.remove(0);
        }

        public List<Entry> entries() {
            return entries;
        }

        public void clear() {
            entries.clear();
            waiting.clear();
            before = null;
            pickedAt = 0;
        }

        @Override
        public void tick() {
            Game g = Hammer.game();
            if (!g.inWorld()) {
                clear();
                return;
            }
            watch(g.inventory(), System.currentTimeMillis());
        }

        @Override
        public void onDisable() {
            clear();
        }

        @Override
        protected void draw(HudCanvas c) {
            long now = System.currentTimeMillis();
            List<Entry> list = entries;
            if (list.isEmpty() && c.editor) list = List.of(new Entry("a", Lang.t("hud.pickup_sample1"), 3, now), new Entry("b", Lang.t("hud.pickup_sample2"), 16, now));
            if (list.isEmpty()) return;
            long keep = Math.round(seconds.value() * 1000);
            float w = 0;
            for (Entry e : list) w = Math.max(w, c.textWidth("+" + e.amount + " " + e.name));
            float pad = c.glass() && background.on() ? 7.5f : 4;
            w += 2 * pad;
            float h = list.size() * HudCanvas.LINE + (pad > 4 ? 7 : 4);
            if (background.on()) c.plate(w, h, 0x70000000);
            float y = pad > 4 ? 4.6f : 3;
            for (Entry e : list) {
                float left = 1f - Math.min(1f, (now - e.at) / (float) keep);
                float alpha = Math.min(1f, left * 4f); // fades over its last quarter
                String amount = "+" + e.amount + " ";
                float x = c.text(amount, pad, y, Draw.alpha(c.glass() ? 0xFF7BEBA0 : 0xFF51CF66, alpha), true);
                c.text(e.name, x, y, Draw.alpha(textColor.argb(), alpha), true);
                y += HudCanvas.LINE;
            }
            c.size(w, h);
        }
    }

    /** „Lot elytrą”: speed, climb and the elytra's durability while you glide. */
    public static final class Elytra extends TextHud {
        private final Setting.Bool climb = bool("elytra_climb", true);
        private final Setting.Bool height = bool("elytra_height", true);
        private final Setting.Bool wear = bool("elytra_wear", true);

        private double lx;
        private double ly;
        private double lz;
        private boolean has;
        private double speed;
        private double rise;

        public Elytra() {
            super("elytra", "feather", false, Anchor.BOTTOM_CENTER);
            order = 3;
        }

        /** The elytra worn on the chest, or null. */
        static Game.Item worn(Game g) {
            List<Game.Item> eq = g.equipment();
            if (eq.size() < 2) return null;
            Game.Item chest = eq.get(1);
            return chest != null && !chest.empty() && chest.id().endsWith("elytra") ? chest : null;
        }

        @Override
        public void tick() {
            Game g = Hammer.game();
            if (!g.inWorld()) {
                has = false;
                return;
            }
            if (has) {
                double dx = g.x() - lx;
                double dy = g.y() - ly;
                double dz = g.z() - lz;
                // blocks a second (20 ticks), eased so the numbers can be read; a teleport is not a speed
                double now = Math.sqrt(dx * dx + dy * dy + dz * dz) * 20;
                if (now < 200) {
                    speed += (now - speed) * 0.3;
                    rise += (dy * 20 - rise) * 0.3;
                }
            }
            lx = g.x();
            ly = g.y();
            lz = g.z();
            has = true;
        }

        @Override
        protected void lines(Game g, boolean editor, List<String[]> out) {
            Game.Item elytra = worn(g);
            boolean gliding = g.flying() && elytra != null;
            if (!gliding && !editor) return;
            out.add(line(Lang.t("hud.speed"), Fmt.num(gliding ? speed : 31.4, 1) + " bl/s"));
            double up = gliding ? rise : -4.2;
            if (climb.on()) out.add(line(Lang.t(up >= 0 ? "hud.elytra_up" : "hud.elytra_down"), Fmt.num(Math.abs(up), 1) + " bl/s"));
            // the height is a coordinate: streamer mode hides it like every other one
            if (height.on() && !Hammer.streamerCoords()) out.add(line(Lang.t("hud.elytra_height"), "Y " + Math.round(g.y())));
            if (wear.on()) {
                if (elytra != null && elytra.damageable()) out.add(line(Lang.t("hud.elytra_wear"), elytra.left() + " / " + elytra.maxDamage()));
                else if (!gliding) out.add(line(Lang.t("hud.elytra_wear"), "312 / 432"));
            }
        }
    }

    /** „Lag serwera”: a note when the server has sent nothing for a few seconds – it is the connection, not your FPS. */
    public static final class Lag extends HudModule {
        private final Setting.Slider after = slider("lag_after", 3f, 2f, 10f, 1f, " s");

        public Lag() {
            super("lag", "tower", Category.GAMEPLAY, false, Anchor.TOP_CENTER);
            order = 2;
        }

        /** Seconds of silence to show, or -1 when everything is fine (or it cannot be told: alone in one's own world). */
        public double silence(Game g, long sinceMs) {
            if (!g.inWorld() || g.singleplayer() || sinceMs < 0) return -1;
            return sinceMs >= Math.round(after.value() * 1000) ? sinceMs / 1000.0 : -1;
        }

        @Override
        protected void draw(HudCanvas c) {
            double s = silence(c.game, Hammer.stats().sinceTimePacket());
            if (s < 0 && !c.editor) return;
            String text = Lang.t("hud.lag", Fmt.num(s < 0 ? 4.2 : s, 1));
            float pulse = 0.75f + 0.25f * (float) Math.sin(System.currentTimeMillis() / 180.0);
            c.banner(text, "tower", 0xFFFFD43B, 0xFFFFF3D0, 0xB58A12, 0xA0402A08, pulse);
        }
    }

    /** „Paczki zasobów”: the resource packs that are on right now, the top one first. */
    public static final class Packs extends TextHud {
        private final Setting.Slider max = slider("packs_max", 4f, 1f, 8f, 1f, "");

        private List<String> packs = List.of();
        private long readAt;

        public Packs() {
            super("packs", "zip", false, Anchor.TOP_RIGHT);
            order = 6;
        }

        @Override
        protected void lines(Game g, boolean editor, List<String[]> out) {
            long now = System.currentTimeMillis();
            if (now - readAt > 2000) {
                packs = g.resourcePacks();
                readAt = now;
            }
            List<String> list = packs;
            if (list.isEmpty() && editor) list = List.of(Lang.t("hud.packs_sample"));
            if (list.isEmpty()) return;
            int limit = Math.round(max.value());
            out.add(line("", Lang.t("hud.packs", list.size())));
            for (int i = 0; i < Math.min(limit, list.size()); i++) out.add(line("", "• " + list.get(i)));
            if (list.size() > limit) out.add(line("", Lang.t("hud.packs_more", list.size() - limit)));
        }
    }
}
