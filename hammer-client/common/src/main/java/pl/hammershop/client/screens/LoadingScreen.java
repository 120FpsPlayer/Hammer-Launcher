package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiState;

import java.util.List;

/**
 * The game's loading screens in the Hammer look: starting the game, new resource packs, a world, a server, the terrain,
 * a world being saved. The game's own screen keeps running underneath – it does the loading, says when it is done and
 * takes the clicks – and this is painted over it: the forge of the {@link Scene}, the words and the progress the game
 * reports, a tip. Nothing here is guessed: without a number from the game the bar only shows that something goes on.
 */
public final class LoadingScreen {
    public enum Kind {
        /** The game starts. */
        START,
        /** Resource packs are being loaded. */
        RELOAD,
        /** A world of one's own is being opened. */
        WORLD,
        /** Connecting to a server. */
        SERVER,
        /** The terrain round the player. */
        TERRAIN,
        /** A world is being saved, a longer job of the game – in the game's own words. */
        MESSAGE
    }

    /** What the game's screen says now. One instance is filled anew every frame. */
    public static final class State {
        public Kind kind = Kind.MESSAGE;
        /** The server's or the world's name, or the game's own words (MESSAGE). */
        public String title = "";
        /** The step the game names („Logowanie…”). */
        public String detail = "";
        /** 0 … 1, or below 0 when the game gives no number. */
        public float progress = -1f;
        /** The game's „Cancel” button in GUI pixels {x, y, w, h}: ours is drawn exactly there, the game takes the click. */
        public float[] cancel;
        public String cancelLabel = "";
        /** How dark a veil lies over the picture (0 … 1) – while it comes and goes. */
        public float veil;
        /** The size of the game's little map of loaded chunks (GUI pixels, 0 = none) … */
        public float map;
        /** … and where its middle goes: written here while drawing. */
        public float mapX;
        public float mapY;

        /** Ready for the next frame. */
        public State clear(Kind kind) {
            this.kind = kind;
            title = "";
            detail = "";
            progress = -1f;
            cancel = null;
            cancelLabel = "";
            veil = 0f;
            map = 0f;
            return this;
        }
    }

    /** The colour under the picture; the game's start screen gets it as its background, so nothing flashes when it fades. */
    public static final int GROUND = 0xFF0B0705;
    /** The tips: null = no key in it, else the key it names (as the player has it now). */
    static final Keys[] TIP_KEYS = {
            Keys.MENU, Keys.ZOOM, Keys.FREELOOK, Keys.WAYPOINTS, Keys.EMOTES, Keys.AUTOWALK, Keys.MAP, Keys.PHOTO, Keys.SESSION, Keys.TODO, Keys.REACTIONS, Keys.SPRAY,
            null, null, null, null, null, null, null, null, null, null, null, null, Keys.CHAT,
    };
    private static final float TIP_SECONDS = 6.5f;

    private final UiState state = new UiState();
    private final Input noInput = new Input();
    private long lastFrame;
    private long since;
    private Kind shown;
    /** The bar moves smoothly to the game's number and never back (a new kind of loading starts anew). */
    private float bar;
    /** Every loading starts with another tip. */
    private int firstTip = (int) ((System.currentTimeMillis() / 1000L) % TIP_KEYS.length);

    /** The tip `index` in the player's language, with the key it names; null when that key has none now. */
    public static String tip(int index) {
        Keys key = TIP_KEYS[index];
        if (key == null) return Hammer.t("loading.tip." + index);
        return Hammer.platform().keyBound(key.id) ? Hammer.t("loading.tip." + index, Hammer.platform().keyName(key.id)) : null;
    }

    private String tipAt(float seconds) {
        int step = firstTip + (int) (seconds / TIP_SECONDS) * 7; // (7 and 25 share no factor: every tip comes round)
        for (int i = 0; i < TIP_KEYS.length; i++) {
            String t = tip((step + i) % TIP_KEYS.length);
            if (t != null) return t;
        }
        return "";
    }

    public void render(Gfx g, State s, float mouseX, float mouseY) {
        long now = System.nanoTime();
        // another loading right after this one (the server, then its terrain) goes on where it was: no new entrance
        if (now - lastFrame > 1_500_000_000L) {
            since = now;
            state.opened = now;
            bar = 0f;
            firstTip = (firstTip + 5) % TIP_KEYS.length;
        }
        float dt = Math.min(0.1f, (now - lastFrame) / 1e9f);
        lastFrame = now;
        if (s.kind != shown) {
            shown = s.kind;
            bar = 0f;
        }
        float seconds = (now - since) / 1e9f;

        Ui ui = new Ui(g, state, noInput, mouseX, mouseY);
        try {
            Draw d = ui.d;
            float scale = d.scale();
            boolean moving = Hammer.animations();
            Scene.draw(ui, Scene.Place.LOADING);
            // the lower half carries the words
            d.gradient(0, ui.h * 0.42f, ui.w, ui.h * 0.58f, 0x00080503, 0xF0080503);
            d.fill(0, 0, ui.w, ui.h, 0x24080503);

            float mid = ui.w / 2f;
            float w = Math.min(420, ui.w - 60);
            float x = mid - w / 2f;

            // ── who we are, quietly ──
            d.logo(16, 13, 20, Draw.alpha(0xFFFFFFFF, 0.95f));
            d.text("HAMMER CLIENT", 42, 17.5f, 9, Theme.TEXT, Font.BOLD);
            d.textRight("Minecraft " + Hammer.platform().minecraftVersion(), ui.w - 16, 18, 8, Theme.MUTED, Font.MEDIUM);

            float y = ui.h * 0.62f;
            // a button of the game sits where the game put it – the words stay clear of it
            float[] cancel = s.cancel == null ? null : new float[] {s.cancel[0] / scale, s.cancel[1] / scale, s.cancel[2] / scale, s.cancel[3] / scale};
            if (cancel != null) y = Math.min(y, cancel[1] - 76);
            y = Math.max(ui.h * 0.30f, y);

            if (s.map > 0) {
                // the game's own map of the chunks being made, in a frame of ours in the corner – the forge stays in view
                float m = s.map / scale;
                float mx = ui.w - m - 26, my = ui.h - m - 26;
                d.shadow(mx - 7, my - 7, m + 14, m + 14, 12, 0x99000000);
                d.panel(mx - 7, my - 7, m + 14, m + 14, 10, 0xF0140E08, Theme.LINE_STRONG);
                s.mapX = (mx + m / 2f) * scale;
                s.mapY = (my + m / 2f) * scale;
            }

            // ── the words ──
            String title = s.kind == Kind.START ? "HAMMER CLIENT" : s.title.isEmpty() ? Hammer.t(titleKey(s.kind)) : s.title;
            float size = s.kind == Kind.START ? 30 : 19;
            d.textCentered(d.ellipsis(title, Math.min(ui.w - 40, 560), size, Font.BOLD), mid, y - (s.kind == Kind.START ? 14 : 2), size, Theme.TEXT, Font.BOLD);
            String detail = s.detail.isEmpty() ? Hammer.t(detailKey(s.kind)) : s.detail;
            float by = y + 42;
            d.text(d.ellipsis(detail, w - 50, 9, Font.MEDIUM), x, by - 14, 9, Theme.MUTED, Font.MEDIUM);

            // ── the bar ──
            boolean known = s.progress >= 0f;
            if (known) {
                float to = Math.min(1f, s.progress);
                bar = Math.max(bar, bar + (to - bar) * (moving ? 1f - (float) Math.exp(-dt * 9f) : 1f));
                d.textRight(Math.round(Math.max(0f, bar > to - 0.01f ? to : bar) * 100) + "%", x + w, by - 15, 10, Theme.accentLight(), Font.BOLD);
            }
            d.rrect(x, by, w, 7, 3.5f, 0xB3000000);
            d.rrect(x + 0.75f, by + 0.75f, w - 1.5f, 5.5f, 2.75f, 0x33FFC48C);
            if (known) {
                float fill = Math.max(7, w * bar);
                d.shadow(x, by, fill, 7, 7, Draw.alpha(Theme.accent(), 0.45f));
                d.rgradient(x, by, fill, 7, 3.5f, Theme.accentLight(), Theme.accentDark());
                Aura.sheen(ui, x, by, fill, 7, 3.5f, 0.4f, 1f);
                d.glow(x + fill - 2, by + 3.5f, 13, Draw.alpha(Theme.accentLight(), 0.55f));
            } else {
                // no number from the game: a light that goes to and fro says it is still working
                float part = w * 0.26f;
                float at = moving ? 0.5f - 0.5f * (float) Math.cos(ui.time * 1.7f) : 0.5f;
                float px = x + (w - part) * at;
                d.shadow(px, by, part, 7, 7, Draw.alpha(Theme.accent(), 0.40f));
                d.rgradient(px, by, part, 7, 3.5f, Theme.accentLight(), Theme.accentDark());
            }

            // ── „Anuluj” – where the game's own button is ──
            float foot = ui.h - 58;
            if (cancel != null) {
                ui.button("loading.cancel", s.cancelLabel, "close", cancel[0], cancel[1], cancel[2], cancel[3], Ui.Style.SECONDARY);
                foot = Math.max(foot, cancel[1] + cancel[3] + 12);
            }

            // ── a tip ──
            if (foot + 34 <= ui.h - 6 && foot > by + 14) {
                float turn = seconds % TIP_SECONDS;
                // (the first one stands at once: the game may work for seconds without drawing another frame)
                float in = seconds < TIP_SECONDS ? 1f : turn / 0.35f;
                float a = moving ? Math.min(1f, Math.min(in, (TIP_SECONDS - turn) / 0.35f)) : 1f;
                List<String> lines = d.wrap(tipAt(seconds), Math.min(460, ui.w - 100), 8.5f, Font.MEDIUM, 2);
                float tw = 0;
                for (String line : lines) tw = Math.max(tw, d.textWidth(line, 8.5f, Font.MEDIUM));
                float cw = tw + 44, ch = 14 + lines.size() * 11.5f;
                float cx = mid - cw / 2f;
                d.panel(cx, foot, cw, ch, 9, 0xC7140E08, Theme.LINE);
                d.icon("info", cx + 12, foot + (ch - 11) / 2f, 11, Theme.accentLight());
                float ly = foot + (ch - lines.size() * 11.5f) / 2f;
                for (String line : lines) {
                    d.text(line, cx + 31, ly, 8.5f, Draw.alpha(Theme.MUTED, a), Font.MEDIUM);
                    ly += 11.5f;
                }
            }
            if (s.veil > 0.003f) d.fill(0, 0, ui.w + 1, ui.h + 1, Draw.alpha(GROUND, Math.min(1f, s.veil)));
            ui.end();
        } catch (RuntimeException e) {
            ui.d.unwind();
            throw e;
        }
    }

    private static String titleKey(Kind kind) {
        return switch (kind) {
            case WORLD -> "loading.world";
            case SERVER -> "loading.server";
            case TERRAIN -> "loading.terrain";
            case RELOAD -> "loading.reload";
            default -> "loading.wait";
        };
    }

    private static String detailKey(Kind kind) {
        return switch (kind) {
            case START -> "loading.start.detail";
            case RELOAD -> "loading.reload.detail";
            case WORLD -> "loading.world.detail";
            case SERVER -> "loading.server.detail";
            case TERRAIN -> "loading.terrain.detail";
            default -> "loading.wait.detail";
        };
    }
}
