package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Session;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiState;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What Hammer adds to the vanilla pause menu, whose own buttons stay untouched: our buttons in the bottom-left corner
 * (friends, the module panel, Discord) and – „Menu pauzy Hammer” – a panel in the top-right corner with this
 * session, the world or server, quick switches for the starred modules and shortcuts to the modules and the HUD editor.
 */
public final class PauseOverlay {
    /** Half the width of the game's own column of buttons, in GUI pixels – the panel must stay clear of it. */
    static final float VANILLA_HALF = 102f;
    static final float PANEL_W = 176f;
    /** At most this many quick switches. */
    public static final int SWITCHES = 6;
    /** Shown while the player has starred nothing yet. */
    static final String[] DEFAULT_SWITCHES = {"fullbright", "minimap", "coords", "togglesprint"};

    private final UiState state = new UiState();
    private final Input noInput = new Input();
    /** What can be clicked, as rectangles in GUI pixels from the last frame: "mods", "discord", "friends", "hud", "session", "switch:<module id>". */
    private final Map<String, float[]> hot = new LinkedHashMap<>();

    public void render(Gfx g, float mouseX, float mouseY) {
        Ui ui = new Ui(g, state, noInput, mouseX, mouseY);
        try {
            hot.clear();
            Config cfg = Hammer.config();
            float s = ui.d.scale();
            if (cfg.pauseButtons) {
                float w = 132;
                float x = 12;
                float y = ui.h - 12 - 28;
                if (!cfg.discordUrl.isEmpty()) {
                    ui.button("discord", Hammer.t("pause.discord"), "discord", x, y, w, 28, Ui.Style.DISCORD);
                    hot.put("discord", new float[] {x * s, y * s, w * s, 28 * s});
                    y -= 34;
                }
                ui.button("mods", Hammer.t("pause.mods"), "puzzle", x, y, w, 28, Ui.Style.PRIMARY);
                hot.put("mods", new float[] {x * s, y * s, w * s, 28 * s});
                if (pl.hammershop.client.core.Friends.available()) {
                    y -= 34;
                    ui.button("friends", Hammer.t("pause.friends"), "users", x, y, w, 28, Ui.Style.SECONDARY);
                    hot.put("friends", new float[] {x * s, y * s, w * s, 28 * s});
                }
                float end = ui.d.text("Hammer Client " + Hammer.version(), x + 2, y - 14, 7.5f, Theme.MUTED, Font.MEDIUM);
                if (Hammer.plus()) PlusBadge.draw(ui.d, end + 6, y - 15.5f, 10, 1f);
            }
            var panel = Modules.pauseMenu;
            if (panel != null && panel.enabled() && fits(g.width(), s)) panel(ui, panel.session(), panel.switches(), s);
            ui.end();
        } catch (RuntimeException e) {
            ui.d.unwind();
            throw e;
        }
    }

    /** The panel has room to the right of the game's buttons on a screen `guiWidth` GUI pixels wide (`s` GUI pixels per UI unit). */
    public static boolean fits(float guiWidth, float s) {
        return guiWidth / 2f - VANILLA_HALF - 6 >= (PANEL_W + 12) * s;
    }

    /** The modules with a quick switch: the starred ones (in panel order), else a few everyday ones. */
    public static List<Module> switches() {
        List<Module> out = new ArrayList<>();
        for (Module m : Modules.ALL) if (m.favorite() && out.size() < SWITCHES) out.add(m);
        if (!out.isEmpty()) return out;
        for (String id : DEFAULT_SWITCHES) {
            Module m = Modules.byId(id);
            if (m != null) out.add(m);
        }
        return out;
    }

    private void panel(Ui ui, boolean session, boolean switches, float s) {
        Draw d = ui.d;
        Game g = Hammer.game();
        List<Module> quick = switches ? switches() : List.of();
        boolean starred = false;
        for (Module m : quick) starred |= m.favorite();
        float w = PANEL_W;
        float h = 44 + (session ? 52 : 0) + (quick.isEmpty() ? 0 : 20 + quick.size() * 22 + (starred ? 0 : 12)) + 34 + (session ? 30 : 0);
        float x = ui.w - w - 12, y = 12;
        if (y + h > ui.h - 8) return; // a tiny window: the game's own menu matters more
        d.shadow(x, y, w, h, 16, 0x80000000);
        d.panel(x, y, w, h, 12, 0xF0161009, Theme.LINE_STRONG);
        d.rgradient(x + 1, y + 1, w - 2, 40, 11, Draw.alpha(Theme.accent(), 0.14f), Draw.alpha(Theme.accent(), 0f));
        d.logo(x + 11, y + 10, 20, 0xFFFFFFFF);
        d.text("Hammer Client", x + 37, y + 9, 10, Theme.TEXT, Font.BOLD);
        String world = Session.worldName(g.worldKey());
        if (Hammer.streamerServer() && !g.singleplayer()) world = Hammer.t("summary.hidden_server");
        d.text(d.ellipsis(world.isEmpty() ? Hammer.version() : world, w - 50, 7.5f, Font.MEDIUM), x + 37.5f, y + 23, 7.5f, Theme.MUTED, Font.MEDIUM);
        float row = y + 44;
        float ix = x + 11, iw = w - 22;

        if (session) {
            Session se = Hammer.session();
            long now = System.currentTimeMillis();
            d.panel(ix, row, iw, 46, 9, Theme.CARD, Theme.LINE);
            d.text(Hammer.t("pause.session"), ix + 9, row + 6, 7, Theme.DIM, Font.BOLD);
            d.text(Session.duration(se.playedMs(now)), ix + 9, row + 16, 13, Theme.TEXT, Font.BOLD);
            String more = Session.distance(se.walked() + se.flown()) + "  ·  " + Hammer.t("pause.blocks", se.placedBlocks() + se.brokenBlocks());
            d.text(d.ellipsis(more, iw - 18, 7, Font.MEDIUM), ix + 9.5f, row + 33, 7, Theme.MUTED, Font.MEDIUM);
            d.icon("session", ix + iw - 22, row + 9, 12, Draw.alpha(Theme.accent(), 0.8f));
            row += 52;
        }
        if (!quick.isEmpty()) {
            d.text(Hammer.t(starred ? "pause.favorites" : "pause.quick"), ix + 1, row + 3, 7, Theme.DIM, Font.BOLD);
            row += 16;
            for (Module m : quick) {
                boolean hover = ui.hover(ix, row, iw, 20);
                d.rrect(ix, row, iw, 20, 7, Draw.alpha(0xFFFFFFFF, hover ? 0.07f : 0.03f));
                d.icon(m.icon, ix + 7, row + 5.5f, 9, m.enabled() ? Theme.accent() : Theme.DIM);
                d.textIn(d.ellipsis(m.name(), iw - 62, 8, Font.MEDIUM), ix + 21, row, 20, 8, Theme.TEXT, Font.MEDIUM);
                ui.toggle("pause." + m.id, m.enabled(), ix + iw - Ui.TOGGLE_W - 4, row + 2);
                hot.put("switch:" + m.id, new float[] {ix * s, row * s, iw * s, 20 * s});
                row += 22;
            }
            if (!starred) {
                d.text(d.ellipsis(Hammer.t("pause.star_hint"), iw - 4, 6.5f, Font.MEDIUM), ix + 1, row + 1, 6.5f, Theme.DIM, Font.MEDIUM);
                row += 12;
            }
            row += 4;
        }
        float half = (iw - 6) / 2f;
        ui.button("pause.modules", Hammer.t("pause.modules"), "puzzle", ix, row, half, 24, Ui.Style.PRIMARY);
        hot.put("mods2", new float[] {ix * s, row * s, half * s, 24 * s});
        ui.button("pause.hud", Hammer.t("pause.hud"), "hud", ix + half + 6, row, half, 24, Ui.Style.SECONDARY);
        hot.put("hud", new float[] {(ix + half + 6) * s, row * s, half * s, 24 * s});
        row += 30;
        if (session && Modules.summary != null && Modules.summary.enabled()) {
            ui.button("pause.card", Hammer.t("pause.card"), "chart", ix, row, iw, 24, Ui.Style.SECONDARY);
            hot.put("session", new float[] {ix * s, row * s, iw * s, 24 * s});
        }
    }

    private static boolean in(float[] r, float x, float y) {
        return r != null && x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3];
    }

    /** What is under the mouse (a key of {@link #hot}), or null. */
    String at(float mouseX, float mouseY) {
        for (Map.Entry<String, float[]> e : hot.entrySet()) if (in(e.getValue(), mouseX, mouseY)) return e.getKey();
        return null;
    }

    /** Where something of ours was drawn last frame: {x, y, w, h} in GUI pixels, or null ("session", "hud", "switch:fps" …). */
    public float[] spot(String what) {
        float[] r = hot.get(what);
        return r == null ? null : r.clone();
    }

    public boolean click(float mouseX, float mouseY) {
        String what = at(mouseX, mouseY);
        if (what == null) return false;
        Hammer.platform().clickSound();
        if (what.startsWith("switch:")) {
            Module m = Modules.byId(what.substring(7));
            if (m != null) m.toggle();
            return true;
        }
        switch (what) {
            case "mods", "mods2" -> Hammer.open(new ModMenuScreen());
            case "friends" -> Hammer.open(new FriendsScreen());
            case "discord" -> Hammer.platform().openUrl(Hammer.config().discordUrl);
            case "hud" -> Hammer.open(new HudEditorScreen());
            case "session" -> Hammer.open(new SessionScreen());
            default -> {
                return false;
            }
        }
        return true;
    }
}
