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
            float width = c.textWidth(title) + 8;
            for (String[] l : lines) width = Math.max(width, Math.min(MAX_WIDTH, c.textWidth(l[0])) + 20);
            float h = (lines.size() + 1) * HudCanvas.LINE + 6;
            if (background.on()) c.plate(width, h, backgroundColor.get());
            int main = accent.argb();
            int text = textColor.argb(0.15f);
            c.text(title, 4, 3, main, true);
            float y = 3 + HudCanvas.LINE + 2;
            for (String[] l : lines) {
                boolean done = !l[1].isEmpty();
                c.d.frame(4, y, 7, 7, 1.5f, 1, done ? Draw.alpha(main, 0.9f) : Draw.alpha(text, 0.7f));
                if (done) c.d.check(4.5f, y + 0.5f, 6, main);
                c.text(fit(c, l[0], width - 20), 15, y, done ? Draw.alpha(text, 0.45f) : text, true);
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

        @Override
        public void onDisable() {
            countdown.reset();
        }

        @Override
        protected void draw(HudCanvas c) {
            long now = System.currentTimeMillis();
            long rang = countdown.sinceRang(now);
            int main = accent.argb();
            if (rang >= 0 && rang < RANG_MS) {
                String text = Lang.t("timer.done");
                float pulse = 0.7f + 0.3f * (float) Math.sin(now / 140.0);
                float w = c.textWidth(text) + 22;
                c.d.rrect(0, 0, w, 14, 3, 0xA0301C06);
                c.d.icon("bell", 4, 2.5f, 9, Draw.alpha(Theme.WARN, pulse));
                c.text(text, 17, 3, Draw.alpha(0xFFFFF0D8, pulse), true);
                c.size(w, 14);
                return;
            }
            boolean set = countdown.set();
            if (!set && !c.editor) return;
            long left = set ? countdown.remaining(now) : 272_000;
            float share = set ? countdown.share(now) : 0.6f;
            String label = Lang.t("hud.timer") + ": ";
            String value = Fmt.clock((left + 999) / 1000) + (set && !countdown.running() ? " " + Lang.t("timer.pause_mark") : "");
            float w = c.textWidth(label + value) + 8;
            float h = HudCanvas.LINE + 7;
            if (background.on()) c.plate(w, h, backgroundColor.get());
            float x = c.text(label, 4, 3, main, true);
            c.text(value, x, 3, textColor.argb(0.15f), true);
            c.d.fill(4, h - 4, w - 8, 1.5f, 0x40FFFFFF);
            c.d.fill(4, h - 4, (w - 8) * share, 1.5f, main);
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
            float w = c.textWidth(text) + 22;
            c.d.rrect(0, 0, w, 14, 3, 0xA0382206);
            c.d.icon("saturation", 4, 2.5f, 9, Draw.alpha(0xFFFFB45A, pulse));
            c.text(text, 17, 3, Draw.alpha(0xFFFFEBD0, pulse), true);
            c.size(w, 14);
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
            float w = c.textWidth(text) + 22;
            c.d.rrect(0, 0, w, 14, 3, 0x90300A0A);
            c.d.icon("inventory", 4, 2.5f, 9, Draw.alpha(Theme.WARN, pulse));
            c.text(text, 17, 3, Draw.alpha(0xFFFFE0E0, pulse), true);
            c.size(w, 14);
        }
    }
}
