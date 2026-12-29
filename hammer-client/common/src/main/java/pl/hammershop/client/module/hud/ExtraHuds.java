package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Countdown;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Todo;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Theme;

import java.util.ArrayList;
import java.util.List;

/** Hammer Client 2.9 on the HUD: the to-do list, the kitchen timer and two more warnings (hunger, a full inventory). */
public final class ExtraHuds {
    private ExtraHuds() {
    }

    /** True once each time a condition starts to hold (a warning's sound must not repeat every tick). */
    static final class Rising {
        private boolean was;

        boolean now(boolean holds) {
            boolean rising = holds && !was;
            was = holds;
            return rising;
        }
    }

    /** „Lista zadań”: the tasks of this world, pinned on the HUD; the list opens with its key. */
    public static final class TodoHud extends HudModule {
        private final Setting.Bool showDone = bool("todo_done", true);
        private final Setting.Slider max = slider("todo_max", 6f, 3f, Todo.LIMIT, 1f, "");
        private final Setting.Color textColor = color("text_color", 0xFFFFFFFF, true);
        private final Setting.Color accent = color("label_color", 0xFFFF9F43, true);
        private final Setting.Bool background = bool("background", true);
        private final Setting.Color backgroundColor = color("background_color", 0x70000000, false);
        static final float MAX_WIDTH = 150;

        public TodoHud() {
            super("todo", "tasks", Category.GAMEPLAY, true, Anchor.TOP_RIGHT);
            order = 8;
        }

        @Override
        public String note() {
            return Lang.t("module.todo.note", Hammer.platform().keyName(Keys.TODO.id));
        }

        /** The lines the HUD shows now: {text, "1" when done}. */
        public List<String[]> lines(Game g, boolean editor) {
            List<String[]> out = new ArrayList<>();
            for (Todo.Task t : Todo.of(g.worldKey())) {
                if (t.done && !showDone.on()) continue;
                if (out.size() >= Math.round(max.value())) break;
                out.add(new String[] {t.text, t.done ? "1" : ""});
            }
            if (out.isEmpty() && editor) {
                out.add(new String[] {Lang.t("todo.sample.0"), "1"});
                out.add(new String[] {Lang.t("todo.sample.1"), ""});
                out.add(new String[] {Lang.t("todo.sample.2"), ""});
            }
            return out;
        }

        private static String fit(HudCanvas c, String text, float width) {
            if (c.textWidth(text) <= width) return text;
            String s = text;
            while (s.length() > 1 && c.textWidth(s + "…") > width) s = s.substring(0, s.length() - 1);
            return s + "…";
        }

        @Override
        protected void draw(HudCanvas c) {
            List<String[]> lines = lines(c.game, c.editor);
            if (lines.isEmpty()) return;
            int open = 0;
            for (String[] l : lines) if (l[1].isEmpty()) open++;
            List<Todo.Task> all = Todo.of(c.game.worldKey());
            int total = all.isEmpty() ? lines.size() : all.size();
            int left = all.isEmpty() ? open : Todo.open(c.game.worldKey());
            String title = Lang.t("todo.hud", total - left, total);
            float pad = c.glass() && background.on() ? 4 : 0;
            float width = c.textWidth(title) + 8;
            for (String[] l : lines) width = Math.max(width, Math.min(MAX_WIDTH, c.textWidth(l[0])) + 20);
            width += 2 * pad;
            float h = (lines.size() + 1) * HudCanvas.LINE + 6 + pad;
            if (background.on()) c.plate(width, h, backgroundColor.get());
            int main = accent.argb();
            int text = textColor.argb(0.15f);
            if (c.glass() && !accent.changed()) main = pl.hammershop.client.ui.Theme.accentLight();
            c.text(title, 4 + pad, 3 + pad * 0.5f, main, true);
            float y = 3 + HudCanvas.LINE + 2 + pad * 0.5f;
            for (String[] l : lines) {
                boolean done = !l[1].isEmpty();
                c.d.frame(4 + pad, y, 7, 7, pad > 0 ? 2.4f : 1.5f, pad > 0 ? 0.8f : 1, done ? Draw.alpha(main, 0.9f) : Draw.alpha(text, 0.7f));
                if (done) c.d.check(4.5f + pad, y + 0.5f, 6, main);
                c.text(fit(c, l[0], width - 20 - 2 * pad), 15 + pad, y, done ? Draw.alpha(text, 0.45f) : text, true);
                y += HudCanvas.LINE;
            }
            c.size(width, h);
        }
    }

    /** „Minutnik”: counts down from the minutes you set, then rings; its key starts and pauses it. */
    public static final class TimerHud extends HudModule {
        private final Setting.Slider minutes = slider("timer_minutes", 5f, 1f, 120f, 1f, " min");
        private final Setting.Bool sound = bool("timer_sound", true);
        private final Setting.Color textColor = color("text_color", 0xFFFFFFFF, true);
        private final Setting.Color accent = color("label_color", 0xFFFF9F43, true);
        private final Setting.Bool background = bool("background", true);
        private final Setting.Color backgroundColor = color("background_color", 0x70000000, false);
        public final Countdown countdown = new Countdown();
        /** How long „Czas minął!” stays on the HUD. */
        static final long RANG_MS = 8000;

        public TimerHud() {
            super("timer", "timer", Category.GAMEPLAY, false, Anchor.TOP_CENTER);
            order = 2;
        }

        @Override
        public String note() {
            return Lang.t("module.timer.note", Hammer.platform().keyName(Keys.TIMER.id));
        }

        /** The key: start, pause, go on. */
        public void press() {
            countdown.press(System.currentTimeMillis(), Math.round(minutes.value()) * 60_000L);
            Hammer.platform().actionBar(Lang.t(countdown.running() ? "timer.started" : "timer.paused", Fmt.clock((countdown.remaining(System.currentTimeMillis()) + 999) / 1000)));
        }

        @Override
        public void tick() {
            if (!countdown.tick(System.currentTimeMillis())) return;
            if (sound.on()) Hammer.platform().softSound(1);
            Hammer.platform().actionBar(Lang.t("timer.done"));
        }

        /** Only the player's own switch ends the countdown – not another profile (also the one a server brings along). */
        @Override
        public void setEnabled(boolean on) {
            if (!on) countdown.reset();
            super.setEnabled(on);
        }

        @Override
        protected void draw(HudCanvas c) {
            long now = System.currentTimeMillis();
            long rang = countdown.sinceRang(now);
            int main = accent.argb();
            if (rang >= 0 && rang < RANG_MS) {
                String text = Lang.t("timer.done");
                float pulse = 0.7f + 0.3f * (float) Math.sin(now / 140.0);
                c.banner(text, "bell", Theme.WARN, 0xFFFFF0D8, 0xC98412, 0xA0301C06, pulse);
                return;
            }
            boolean set = countdown.set();
            if (!set && !c.editor) return;
            long left = set ? countdown.remaining(now) : 272_000;
            float share = set ? countdown.share(now) : 0.6f;
            String label = Lang.t("hud.timer") + ": ";
            String value = Fmt.clock((left + 999) / 1000) + (set && !countdown.running() ? " " + Lang.t("timer.pause_mark") : "");
            if (c.glass()) {
                label = Lang.t("hud.timer") + " ";
                if (!accent.changed()) main = pl.hammershop.client.ui.Theme.accentLight();
            }
            float pad = c.glass() && background.on() ? 8 : 4;
            float w = c.textWidth(label) + c.boldWidth(value, 8) + 2 * pad;
            float h = HudCanvas.LINE + (pad > 4 ? 12 : 7);
            if (background.on()) c.plate(w, h, backgroundColor.get());
            float ty = pad > 4 ? 5 : 3, by = h - (pad > 4 ? 6 : 4);
            float x = c.text(label, pad, ty, main, true);
            if (c.glass()) c.bold(value, x, ty, 8, textColor.argb(0.15f), true);
            else c.text(value, x, ty, textColor.argb(0.15f), true);
            c.d.rrect(pad, by, w - 2 * pad, 1.6f, 0.8f, 0x40FFFFFF);
            c.d.rrect(pad, by, Math.max(1.6f, (w - 2 * pad) * share), 1.6f, 0.8f, main);
            c.size(w, h);
        }
    }

    /** „Ostrzeżenie o głodzie”: a banner (and a soft amber vignette, a quiet sound) when the hunger bar runs low. */
    public static final class HungerWarning extends HudModule {
        private final Setting.Slider limit = slider("food", 3f, 1f, 8f, 0.5f, "");
        private final Setting.Bool vignette = bool("warn_vignette", false);
        private final Setting.Bool sound = bool("warn_sound", true);
        private final Rising rising = new Rising();

        public HungerWarning() {
            super("lowfood", "saturation", Category.GAMEPLAY, false, Anchor.BOTTOM_CENTER);
            order = 3;
        }

        private boolean low(Game g) {
            return g.inWorld() && g.health() > 0 && g.food() <= limit.value() * 2f;
        }

        @Override
        public void tick() {
            if (rising.now(low(Hammer.game())) && sound.on()) Hammer.platform().softSound(0);
        }

        /** How strong the vignette is right now, 0–1 (0 = none). */
        public float vignette(Game g) {
            if (!vignette.on() || !low(g)) return 0f;
            return 0.35f + 0.25f * (1f - g.food() / Math.max(1f, limit.value() * 2f));
        }

        @Override
        protected void draw(HudCanvas c) {
            boolean low = low(c.game);
            if (!low && !c.editor) return;
            String text = Lang.t("hud.low_food", Fmt.num((low ? c.game.food() : 5) / 2f, 1));
            float pulse = 0.75f + 0.25f * (float) Math.sin(System.currentTimeMillis() / 200.0);
            c.banner(text, "saturation", 0xFFFFB45A, 0xFFFFEBD0, 0xB56A14, 0xA0382206, pulse);
        }
    }

    /** „Pełny ekwipunek”: a banner when the inventory is (almost) full – before the next ore stays on the ground. */
    public static final class InventoryWarning extends HudModule {
        private final Setting.Slider free = slider("free_slots", 0f, 0f, 5f, 1f, "");
        private final Setting.Bool sound = bool("warn_sound", true);
        private final Rising rising = new Rising();

        public InventoryWarning() {
            super("invfull", "inventory", Category.GAMEPLAY, false, Anchor.BOTTOM_CENTER);
            order = 4;
        }

        /** Empty slots among the 36 of the inventory; -1 when it is not known (outside a world). */
        public static int freeSlots(Game g) {
            List<Game.Item> items = g.inventory();
            if (!g.inWorld() || items.isEmpty()) return -1;
            int n = 0;
            for (Game.Item i : items) if (i.empty()) n++;
            return n;
        }

        private boolean full(Game g) {
            int n = freeSlots(g);
            return n >= 0 && g.health() > 0 && n <= Math.round(free.value());
        }

        @Override
        public void tick() {
            if (rising.now(full(Hammer.game())) && sound.on()) Hammer.platform().softSound(0);
        }

        @Override
        protected void draw(HudCanvas c) {
            boolean full = full(c.game);
            if (!full && !c.editor) return;
            int n = full ? freeSlots(c.game) : 0;
            String text = n <= 0 ? Lang.t("hud.inv_full") : Lang.t("hud.inv_left", n);
            float pulse = 0.75f + 0.25f * (float) Math.sin(System.currentTimeMillis() / 200.0);
            c.banner(text, "inventory", Theme.WARN, 0xFFFFE0E0, 0xB3261E, 0x90300A0A, pulse);
        }
    }
}
