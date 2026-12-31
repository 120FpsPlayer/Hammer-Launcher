package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.PauseBook.Entry;
import pl.hammershop.client.api.Platform.PauseBook.Kind;
import pl.hammershop.client.core.Session;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/**
 * „Menu gry” (Esc) in the Hammer look. Every button of the game's own pause menu is here under its own words – also one
 * another mod or the server put there – and a click presses the real one ({@link Platform.PauseBook}), so leaving a
 * world, a report being written or a mod's screen work as they always did. On the left the game's menu, on the right
 * („Menu pauzy Hammer”) this session, quick switches of the starred modules and shortcuts of ours.
 */
public class GameMenuScreen extends UiScreen {
    static final float MENU_W = 236f;
    static final float SIDE_W = 196f;

    private final Platform.PauseBook book;
    private List<Entry> entries = List.of();
    private long readAt;

    public GameMenuScreen() {
        book = Hammer.platform().pauseBook();
    }

    @Override
    public void opened() {
        readAt = 0;
        if (book != null) book.open();
    }

    @Override
    public boolean pausesGame() {
        return true; // as the game's own pause menu: a world of one's own stands still
    }

    /** The game's buttons – asked again a few times a second (one may light up or go grey while the menu is open). */
    private List<Entry> entries() {
        long now = System.nanoTime();
        if (book != null && (readAt == 0 || now - readAt > 250_000_000L)) {
            readAt = now;
            entries = book.entries();
        }
        return entries;
    }

    private static Entry first(List<Entry> all, Kind kind) {
        for (Entry e : all) if (e.kind() == kind) return e;
        return null;
    }

    static String icon(Kind kind) {
        return switch (kind) {
            case RESUME -> "back";
            case ADVANCEMENTS -> "star";
            case STATS -> "chart";
            case OPTIONS -> "gear";
            case WORLD -> "world";
            case LAN -> "wifi";
            case PLAYERS -> "users";
            case FRIENDS -> "invite";
            case FEEDBACK -> "message";
            case BUGS -> "error";
            case QUIT -> "quit";
            case OTHER -> "grid";
        };
    }

    /** Where the player is: the world's name, or the server (hidden in streamer mode). */
    public static String place(Game g) {
        if (!g.singleplayer() && Hammer.streamerServer()) return Hammer.t("summary.hidden_server");
        Platform.PauseBook book = Hammer.platform().pauseBook();
        String own = book == null || !g.singleplayer() ? "" : book.worldName();
        String name = own.isBlank() ? Session.worldName(g.worldKey()) : own;
        return name.isEmpty() ? Hammer.t("gamemenu.title") : name;
    }

    /** The line under it: „Świat jednoosobowy · Minecraft 1.21.8” / „24 ms · 12 graczy · Minecraft 1.21.8”. */
    static String placeLine(Game g) {
        String version = "Minecraft " + Hammer.platform().minecraftVersion();
        if (g.singleplayer()) return Hammer.t("gamemenu.single") + "  ·  " + version;
        List<String> parts = new ArrayList<>();
        if (g.ping() >= 0) parts.add(g.ping() + " ms");
        int players = g.onlinePlayers().size();
        if (players > 0) parts.add(Hammer.t("gamemenu.players", players));
        parts.add(version);
        return String.join("  ·  ", parts);
    }

    /** The numbers of the HUD would shine through the words of the menu (older games do not blur what is behind). */
    @Override
    public boolean hidesHud() {
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Game g = Hammer.game();
        List<Entry> all = entries();
        float in = ui.enter(0f, 0.35f);
        Backdrop.dim(ui, 0.34f * in);
        d.fade(0, 0, ui.w * 0.66f, ui.h, Draw.alpha(0xFF080503, 0.80f * in), false);
        d.gradient(0, ui.h * 0.62f, ui.w, ui.h * 0.38f, 0x00080503, Draw.alpha(0xFF080503, 0.55f * in));
        Backdrop.embers(ui);

        List<Entry> half = new ArrayList<>();
        List<Entry> small = new ArrayList<>();
        for (Entry e : all) {
            switch (e.kind()) {
                case RESUME, OPTIONS, QUIT -> {
                }
                case FEEDBACK, BUGS -> small.add(e);
                // „Zgłaszanie graczy” has nobody to show in a world of one's own
                case PLAYERS -> {
                    if (e.enabled() || !g.singleplayer()) half.add(e);
                }
                default -> half.add(e);
            }
        }
        // „Postępy” and „Statystyki” side by side in every version; an odd one out at the end has a whole row for its longer words
        half.sort(java.util.Comparator.comparingInt(e -> e.kind() == Kind.ADVANCEMENTS ? 0 : e.kind() == Kind.STATS ? 1 : 2));
        Entry resume = first(all, Kind.RESUME);
        Entry settings = first(all, Kind.OPTIONS);
        Entry quit = first(all, Kind.QUIT);

        // everything has to fit, also in a small window with many buttons of other mods: the rows get lower then
        int rows = (half.size() + 1) / 2;
        float want = 66 + 40 + 2 * 36 + rows * 32 + 8 + 30 + (small.isEmpty() ? 0 : 28);
        float k = Math.max(0.66f, Math.min(1f, (ui.h - 54) / want));
        float big = 34 * k, bigGap = 6 * k, row = 26 * k, rowGap = 6 * k;
        float left = Math.max(30, ui.w * 0.07f) - (1 - in) * 22;
        float y = Math.max(16, (ui.h - 26 - want * k) / 2f);

        // ── where we are ──
        Aura.halo(ui, left + 21, y + 21, 44, in, true);
        float bob = Hammer.animations() ? (float) Math.sin(ui.time * 1.4f) * 1.6f : 0f;
        if (Christmas.on()) Christmas.hat(d, left, y + bob, 42, Draw.alpha(0xFFFFFFFF, in));
        d.logo(left, y + bob, 42, Draw.alpha(0xFFFFFFFF, in));
        d.text(d.ellipsis(place(g), MENU_W - 54, 17, Font.BOLD), left + 52, y + 3, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        d.text(d.ellipsis(placeLine(g), MENU_W + 40, 8.5f, Font.MEDIUM), left + 52.5f, y + 26, 8.5f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
        y += 50 + 12 * k;

        // ── the game's own menu ──
        if (item(ui, "resume", "back", resume == null ? Hammer.t("gamemenu.resume") : resume.label(), left, y, MENU_W, big + 4 * k, true, 0.02f)) {
            Hammer.back(this);
            return;
        }
        y += big + 4 * k + bigGap;
        if (settings != null) {
            if (item(ui, "settings", "gear", trimmed(settings.label()), left, y, MENU_W, big, false, 0.05f)) press(settings);
            y += big + bigGap;
        }
        if (item(ui, "mods", "puzzle", Hammer.t("pause.mods"), left, y, MENU_W, big, false, 0.08f)) {
            Hammer.open(child(new ModMenuScreen()));
        }
        y += big + bigGap + 2 * k;

        float halfW = (MENU_W - rowGap) / 2f;
        for (int i = 0; i < half.size(); i++) {
            Entry e = half.get(i);
            float a = ui.enter(0.10f + 0.02f * i, 0.35f);
            boolean last = i == half.size() - 1 && (i & 1) == 0; // an odd one takes the whole row
            if (a > 0.02f && tile(ui, e, left + (i & 1) * (halfW + rowGap) - (1 - a) * 14, y, last ? MENU_W : halfW, row, a)) press(e);
            if ((i & 1) == 1 || last) y += row + rowGap;
        }
        y += 4 * k;
        if (quit != null) {
            float a = ui.enter(0.18f, 0.35f);
            if (a > 0.02f && ui.button("quit", quit.label(), "quit", left - (1 - a) * 14, y, MENU_W, 28 * k, Ui.Style.DANGER, quit.enabled())) press(quit);
            y += 28 * k + 8 * k;
        }
        // the quiet ones: feedback, bugs – and the way to the game's own menu
        float x = left;
        for (Entry e : small) {
            float w = d.textWidth(trimmed(e.label()), 7.5f, Font.MEDIUM);
            if (link(ui, "small." + e.index(), trimmed(e.label()), x, y, w, e.enabled())) press(e);
            x += w + 16;
        }

        if (Modules.pauseMenu != null && Modules.pauseMenu.enabled()) side(ui, in);

        // foot
        d.text("Hammer Client " + Hammer.version(), 12, ui.h - 15, 7.5f, Theme.DIM, Font.MEDIUM);
        String classic = Hammer.t("gamemenu.classic");
        float cw = d.textWidth(classic, 7.5f, Font.MEDIUM);
        if (link(ui, "classic", classic, ui.w - 12 - cw, ui.h - 15, cw, true) && book != null) book.classic();
    }

    private void press(Entry e) {
        if (book != null && e.enabled()) book.press(e);
    }

    /** One of our own screens opened from here: Back comes back to this menu. */
    private UiScreen child(UiScreen screen) {
        screen.parent = this;
        return screen;
    }

    /** „Ustawienia...” → „Ustawienia”: the dots say „opens a screen” in the game's menu, here everything does. */
    static String trimmed(String label) {
        String s = label.strip();
        while (s.endsWith(".") || s.endsWith("…")) s = s.substring(0, s.length() - 1).strip();
        return s.isEmpty() ? label : s;
    }

    // ───────────── the buttons ─────────────

    /** A big row: an icon in its own light, the words, an arrow that comes closer under the mouse. */
    private static boolean item(Ui ui, String id, String icon, String title, float x, float y, float w, float h, boolean primary, float delay) {
        Draw d = ui.d;
        float in = ui.enter(delay, 0.35f);
        if (in < 0.02f) return false;
        x -= (1 - in) * 16;
        boolean hot = ui.hover(x, y, w, h);
        ui.mark("gamemenu." + id, x, y, w, h);
        float a = ui.hoverAnim("gm." + id, hot);
        float grow = 5 * a;
        int text;
        if (primary) {
            float breathe = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 1.6f) : 0.5f;
            d.shadow(x, y + 2, w + grow, h, 8 + 6 * a + 3 * breathe, Draw.alpha(Theme.accent(), (0.22f + 0.1f * breathe + 0.22f * a) * in));
            d.rgradient(x, y, w + grow, h, 9, Draw.alpha(Draw.mix(Theme.accentLight(), 0xFFFFFFFF, 0.2f * a), in), Draw.alpha(Draw.mix(Theme.accentDark(), Theme.accent(), a), in));
            Aura.sheen(ui, x, y, w + grow, h, 9, 0.6f, in);
            text = Draw.alpha(Theme.INK, in);
        } else {
            d.panel(x, y, w + grow, h, 9, Draw.alpha(Draw.mix(0xFF17110B, 0xFF2A2017, a), 0.92f * in), Draw.alpha(Draw.mix(Theme.LINE, Theme.accent(), a), in));
            d.rrect(x, y + 8, 2.5f * a + 0.01f, h - 16, 1.2f, Draw.alpha(Theme.accent(), a * in));
            text = Draw.alpha(Theme.TEXT, in);
        }
        float box = h - 12;
        d.rrect(x + 6, y + 6, box, box, 6, primary ? Draw.alpha(0xFF2A1405, 0.16f * in) : Draw.alpha(Theme.accent(), (0.12f + 0.1f * a) * in));
        float size = box * 0.55f;
        d.icon(icon, x + 6 + (box - size) / 2f, y + 6 + (box - size) / 2f, size, primary ? text : Draw.alpha(Theme.accent(), in));
        d.textIn(d.ellipsis(title, w - box - 46, 11, Font.BOLD), x + box + 16, y, h, 11, text, Font.BOLD);
        d.icon("right", x + w + grow - 18 + 3 * a, y + (h - 9) / 2f, 9, primary ? text : Draw.alpha(Theme.MUTED, (0.35f + 0.65f * a) * in));
        return ui.click(x, y, w, h) && clicked();
    }

    /** A half-width button of the game's menu. */
    private static boolean tile(Ui ui, Entry e, float x, float y, float w, float h, float in) {
        Draw d = ui.d;
        boolean on = e.enabled();
        ui.mark("gamemenu." + (e.kind() == Kind.OTHER ? "other." + e.index() : e.kind().name().toLowerCase(java.util.Locale.ROOT)), x, y, w, h);
        float a = ui.hoverAnim("gmt." + e.index(), on && ui.hover(x, y, w, h));
        d.panel(x, y, w, h, 7, Draw.alpha(Draw.mix(0xFF17110B, 0xFF2A2017, a), (on ? 0.90f : 0.55f) * in), Draw.alpha(Draw.mix(Theme.LINE, Theme.accent(), a), in));
        d.icon(icon(e.kind()), x + 9, y + (h - 10) / 2f, 10, Draw.alpha(on ? Theme.accent() : Theme.DIM, in));
        // the game's own friend list (26.x) beside ours: say which is which
        String label = e.kind() == Kind.FRIENDS && pl.hammershop.client.core.Friends.available() ? Hammer.t("gamemenu.mc_friends") : trimmed(e.label());
        d.textIn(d.ellipsis(label, w - 32, 8.5f, Font.BOLD), x + 25, y, h, 8.5f, Draw.alpha(on ? Theme.TEXT : Theme.DIM, in), Font.BOLD);
        // a name too long for its button is said in full under the mouse
        if (ui.hover(x, y, w, h) && d.textWidth(label, 8.5f, Font.BOLD) > w - 32) ui.tooltip(label);
        return on && ui.click(x, y, w, h) && clicked();
    }

    private static boolean link(Ui ui, String id, String label, float x, float y, float w, boolean on) {
        ui.mark("gamemenu." + id, x - 3, y - 4, w + 6, 17);
        float a = ui.hoverAnim("gml." + id, on && ui.hover(x - 3, y - 4, w + 6, 17));
        ui.d.text(label, x, y, 7.5f, on ? Draw.mix(Theme.DIM, Theme.accentLight(), a) : Draw.alpha(Theme.DIM, 0.5f), Font.MEDIUM);
        if (a > 0.02f) ui.d.fill(x, y + 10, w * a, 0.75f, Draw.alpha(Theme.accentLight(), 0.7f * a));
        return on && ui.click(x - 3, y - 4, w + 6, 17) && clicked();
    }

    private static boolean clicked() {
        Hammer.platform().clickSound();
        return true;
    }

    // ───────────── „Menu pauzy Hammer”: our side ─────────────

    private void side(Ui ui, float in) {
        Draw d = ui.d;
        boolean session = Modules.pauseMenu.session();
        List<Module> quick = Modules.pauseMenu.switches() ? PauseOverlay.switches() : List.of();
        boolean music = Modules.nowPlaying != null && Modules.nowPlaying.enabled() && MusicBar.there();
        boolean starred = false;
        for (Module m : quick) starred |= m.favorite();
        float w = SIDE_W;
        float x = ui.w - w - Math.max(24, ui.w * 0.05f) + (1 - in) * 22;
        if (x < Math.max(30, ui.w * 0.07f) + MENU_W + 24) return; // a narrow window: the game's menu matters more
        List<String[]> own = shortcuts();
        float buttons = ((own.size() + 1) / 2) * 30;
        float h = 16 + (session ? 92 : 0) + (music ? MusicBar.H + 12 : 0) + (quick.isEmpty() ? 0 : 18 + quick.size() * 23 + (starred ? 0 : 12) + 4) + buttons + 6;
        while (h > ui.h - 40 && quick.size() > 1) { // a low window: fewer switches
            quick = quick.subList(0, quick.size() - 1);
            h -= 23;
        }
        float y = Math.max(16, (ui.h - h - 20) / 2f);
        d.shadow(x, y, w, h, 16, Draw.alpha(0xFF000000, 0.5f * in));
        d.panel(x, y, w, h, 12, Draw.alpha(0xFF140E08, 0.90f * in), Draw.alpha(Theme.LINE_STRONG, in));
        Aura.edge(ui, x, y, w, h, 12, in);
        if (in < 0.6f) return;
        float ix = x + 12, iw = w - 24;
        float row = y + 12;

        if (session) {
            Session se = Hammer.session();
            long now = System.currentTimeMillis();
            d.icon("session", ix, row + 0.5f, 9, Theme.accent());
            d.text(Hammer.t("pause.session"), ix + 14, row + 1, 7.5f, Theme.MUTED, Font.BOLD);
            d.text(Session.duration(se.playedMs(now)), ix, row + 14, 20, Theme.TEXT, Font.BOLD);
            String[][] tiles = {{"speed", Session.distance(se.walked() + se.flown()), Hammer.t("summary.walked")}, {"blocks", String.valueOf(se.placedBlocks() + se.brokenBlocks()), Hammer.t("gamemenu.blocks")}};
            float tw = (iw - 6) / 2f;
            for (int i = 0; i < 2; i++) {
                float tx = ix + i * (tw + 6);
                d.panel(tx, row + 42, tw, 34, 8, Theme.CARD, Theme.LINE);
                d.icon(tiles[i][0], tx + 8, row + 49, 9, Theme.accentLight());
                d.text(d.ellipsis(tiles[i][1], tw - 26, 9.5f, Font.BOLD), tx + 21, row + 47, 9.5f, Theme.TEXT, Font.BOLD);
                d.text(d.ellipsis(tiles[i][2], tw - 14, 7, Font.MEDIUM), tx + 8, row + 62, 7, Theme.DIM, Font.MEDIUM);
            }
            row += 92;
        }
        if (music) {
            MusicBar.render(ui, ix, row, iw);
            d.fill(ix, row + MusicBar.H + 1.5f, iw, 0.75f, Theme.LINE);
            row += MusicBar.H + 12;
        }
        if (!quick.isEmpty()) {
            d.icon("star", ix, row + 0.5f, 9, Theme.accent());
            d.text(Hammer.t(starred ? "pause.favorites" : "pause.quick"), ix + 14, row + 1, 7.5f, Theme.MUTED, Font.BOLD);
            row += 18;
            for (Module m : quick) {
                boolean hover = ui.hover(ix, row, iw, 20);
                ui.mark("gamemenu.switch." + m.id, ix, row, iw, 20);
                float a = ui.hoverAnim("gms." + m.id, hover);
                d.rrect(ix, row, iw, 20, 7, Draw.alpha(0xFFFFFFFF, 0.03f + 0.05f * a));
                d.icon(m.icon, ix + 7, row + 5.5f, 9, m.enabled() ? Theme.accent() : Theme.DIM);
                d.textIn(d.ellipsis(m.name(), iw - 62, 8, Font.MEDIUM), ix + 21, row, 20, 8, Theme.TEXT, Font.MEDIUM);
                // the whole row is the switch – read before the little toggle takes the click for itself
                if (ui.click(ix, row, iw, 20)) {
                    clicked();
                    m.toggle();
                }
                ui.toggle("gm.switch." + m.id, m.enabled(), ix + iw - Ui.TOGGLE_W - 4, row + 2);
                row += 23;
            }
            if (!starred) {
                d.text(d.ellipsis(Hammer.t("pause.star_hint"), iw - 4, 6.5f, Font.MEDIUM), ix + 1, row, 6.5f, Theme.DIM, Font.MEDIUM);
                row += 12;
            }
            row += 4;
        }
        float half = (iw - 6) / 2f;
        for (int i = 0; i < own.size(); i++) {
            String[] b = own.get(i);
            boolean last = i == own.size() - 1 && (i & 1) == 0;
            if (ui.button("gamemenu." + b[0], b[2], b[1], ix + (i & 1) * (half + 6), row, last ? iw : half, 24, "discord".equals(b[0]) ? Ui.Style.DISCORD : Ui.Style.SECONDARY)) shortcut(b[0]);
            if ((i & 1) == 1 || last) row += 30;
        }
    }

    /** Our own shortcuts under the switches: {id, icon, words}. */
    private static List<String[]> shortcuts() {
        List<String[]> out = new ArrayList<>();
        out.add(new String[] {"hud", "hud", Hammer.t("gamemenu.hud")});
        if (Modules.photo != null && Modules.photo.enabled() && Hammer.platform().supports(Platform.Feature.PHOTO)) out.add(new String[] {"photo", "camera", Hammer.t("gamemenu.photo")});
        if (pl.hammershop.client.core.Friends.available()) out.add(new String[] {"friends", "users", Hammer.t("pause.friends")});
        if (pl.hammershop.client.core.Friends.available()) {
            int unread = pl.hammershop.client.core.Chats.unread();
            out.add(new String[] {"chat", "chat", unread > 0 ? Hammer.t("chats.title_new", Math.min(99, unread)) : Hammer.t("chats.title")});
        }
        if (Modules.summary != null && Modules.summary.enabled()) out.add(new String[] {"session", "session", Hammer.t("pause.card")});
        if (!Hammer.config().discordUrl.isEmpty()) out.add(new String[] {"discord", "discord", "Discord"});
        return out;
    }

    private void shortcut(String id) {
        switch (id) {
            case "hud" -> Hammer.open(child(new HudEditorScreen()));
            case "photo" -> Hammer.open(new PhotoScreen()); // (its Esc goes back to the game, as with the key)
            case "friends" -> Hammer.open(child(new FriendsScreen()));
            case "chat" -> Hammer.open(child(new ChatScreen()));
            case "session" -> Hammer.open(child(new SessionScreen()));
            default -> Hammer.platform().openUrl(Hammer.config().discordUrl);
        }
    }
}
