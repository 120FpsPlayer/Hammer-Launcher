package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

/** The Hammer main menu that replaces the vanilla title screen. */
public class MainMenuScreen extends UiScreen {
    private static final int TIPS = 6;
    private static final int NEWS = 10;

    @Override
    public boolean escape() {
        return false; // nothing to go back to
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        Platform p = Hammer.platform();
        // the living scene: the forge island floats between the menu and the news; the left side stays dark for the buttons
        Scene.draw(ui, Scene.Place.MENU, true);
        d.g.glassBehind();
        boolean christmas = Christmas.on();
        float greeting = christmas ? 16 : 0; // room for the Christmas greeting under the name

        float in = ui.enter(0f, 0.55f);
        float left = Math.max(36, ui.w * 0.075f) - (1 - in) * 24;
        float menuW = 232;
        float itemH = 36;
        float gap = 8;
        boolean realms = p.supports(Platform.Feature.REALMS);
        float blockH = 78 + greeting + (realms ? 5 : 4) * (itemH + gap) + 30;
        float top = Math.max(18, (ui.h - blockH) / 2f - 6);
        int fade = Math.round(in * 255);

        // Logo and name; the logo floats a little in its halo.
        Aura.halo(ui, left + 30, top + 30, 62, in, true);
        float bob = Hammer.animations() ? (float) Math.sin(ui.time * 1.4f) * 2.2f : 0f;
        if (christmas) Christmas.hat(d, left, top + bob, 60, (fade << 24) | 0xFFFFFF);
        d.logo(left, top + bob, 60, (fade << 24) | 0xFFFFFF);
        d.text("HAMMER", left + 72, top + 6, 30, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        d.text("CLIENT", left + 73, top + 37, 15, Draw.alpha(Theme.accent(), in), Font.BOLD);

        if (christmas) Christmas.greeting(d, left + 2, top + 68, in);

        float y = top + 78 + greeting;
        if (item(ui, "single", "user", Hammer.t("title.singleplayer"), Hammer.t("title.singleplayer.sub"), left, y, menuW, itemH, true, 0.05f)) {
            // our own world screen; the game's own list where it is switched off or this game version cannot do it
            if (Hammer.worldsScreen()) Hammer.open(new WorldsScreen(this));
            else p.showVanilla(Platform.Vanilla.SINGLEPLAYER, this);
        }
        y += itemH + gap;
        if (item(ui, "multi", "users", Hammer.t("title.multiplayer"), Hammer.t("title.multiplayer.sub"), left, y, menuW, itemH, false, 0.10f)) {
            // „Ekran serwerów Hammer” – the game's own list in our look; switched off (or not there) → the game's screen
            if (Hammer.serversScreen()) Hammer.open(new ServersScreen(this));
            else p.showVanilla(Platform.Vanilla.MULTIPLAYER, this);
        }
        y += itemH + gap;
        if (realms) {
            // Realms: the game's own Realms screen, under the same condition as the game's title screen
            String blocked = p.realmsBlocked();
            if (item(ui, "realms", "portal", Hammer.t("title.realms"), Hammer.t("title.realms.sub"), left, y, menuW, itemH, false, 0.125f)) {
                if (blocked == null) Hammer.openRealms(this);
            } else if (blocked != null && ui.hover(left, y, menuW, itemH)) ui.tooltip(blocked);
            y += itemH + gap;
        }
        if (item(ui, "mods", "puzzle", Hammer.t("title.mods"), Hammer.t("title.mods.sub", p.keyName(Keys.MENU.id)), left, y, menuW, itemH, false, 0.15f)) {
            ModMenuScreen s = new ModMenuScreen();
            s.parent = this;
            Hammer.open(s);
        }
        y += itemH + gap;
        if (item(ui, "options", "gear", Hammer.t("title.options"), Hammer.t("title.options.sub"), left, y, menuW, itemH, false, 0.20f)) {
            // „Ustawienia Hammer” – the game's own options in our look; switched off (or not there) → the game's screen
            if (Hammer.optionsScreen()) Hammer.open(new OptionsScreen(this));
            else p.showVanilla(Platform.Vanilla.OPTIONS, this);
        }
        y += itemH + gap + 2;

        // Discord · quit
        float half = (menuW - 6) / 2f;
        float a = ui.enter(0.25f, 0.5f);
        if (a > 0.02f) {
            boolean hasDiscord = !cfg.discordUrl.isEmpty();
            if (ui.button("discord", "Discord", "discord", left, y, half, 24, Ui.Style.DISCORD, hasDiscord)) p.openUrl(cfg.discordUrl);
            if (ui.button("quit", Hammer.t("title.quit"), "quit", left + half + 6, y, half, 24, Ui.Style.DANGER)) p.quit();
        }

        // Right column: what's new + tip.
        float cardW = Math.min(300, ui.w - (left + menuW) - 70);
        if (cardW >= 200) {
            float cin = ui.enter(0.2f, 0.6f);
            float cx = ui.w - cardW - Math.max(30, ui.w * 0.05f) + (1 - cin) * 24;
            float row = ui.h < 340 ? 18 : 22; // (a small window: the tip under the card still fits)
            float cardH = 48 + NEWS * row;
            float cy = Math.max(18, (ui.h - cardH - 64) / 2f);
            int ca = Math.round(cin * 255);
            if (ca > 4) {
                d.shadow(cx, cy, cardW, cardH, 14, Draw.alpha(0xFF000000, 0.45f * cin));
                d.panel(cx, cy, cardW, cardH, 12, Draw.alpha(0xFF140E08, 0.86f * cin), Draw.alpha(Theme.LINE_STRONG, cin));
                d.icon("magic", cx + 16, cy + 15, 12, Draw.alpha(Theme.accent(), cin));
                d.text(Hammer.t("news.title"), cx + 34, cy + 13, 11.5f, Draw.alpha(Theme.TEXT, cin), Font.BOLD);
                String tag = "v" + Hammer.version();
                float tw = d.textWidth(tag, 7.5f, Font.BOLD) + 12;
                d.rrect(cx + cardW - tw - 14, cy + 13, tw, 14, 7, Draw.alpha(Theme.accent(), 0.18f * cin));
                d.textIn(tag, cx + cardW - tw - 8, cy + 13, 14, 7.5f, Draw.alpha(Theme.accentLight(), cin), Font.BOLD);
                for (int i = 0; i < NEWS; i++) {
                    float ry = cy + 42 + i * row;
                    d.circle(cx + 20, ry + 6, 2.2f, Draw.alpha(Theme.accent(), cin));
                    d.text(d.ellipsis(Hammer.t("news." + i), cardW - 46, 8.5f, Font.MEDIUM), cx + 30, ry, 8.5f, Draw.alpha(Theme.MUTED, cin), Font.MEDIUM);
                }
                // tip of the moment
                float ty = cy + cardH + 12;
                int tip = (int) ((System.currentTimeMillis() / 9000L) % TIPS);
                d.panel(cx, ty, cardW, 40, 10, Draw.alpha(0xFF140E08, 0.7f * cin), Draw.alpha(Theme.LINE, cin));
                d.icon("info", cx + 14, ty + 13.5f, 13, Draw.alpha(Theme.accentLight(), cin));
                // tips that name a key show the one the player has now (keys can be changed in the panel)
                Keys key = tip == 1 ? Keys.ZOOM : tip == 5 ? Keys.WAYPOINTS : Keys.MENU;
                java.util.List<String> lines = d.wrap(Hammer.t("tip." + tip, p.keyName(key.id)), cardW - 50, 8f, Font.MEDIUM, 2);
                float ly = ty + (40 - lines.size() * 11) / 2f;
                for (String line : lines) {
                    d.text(line, cx + 36, ly, 8f, Draw.alpha(Theme.MUTED, cin), Font.MEDIUM);
                    ly += 11;
                }
            }
        }

        // Account (top right) and footer.
        String user = Hammer.ownName(); // (streamer mode: the name picked for the stream, or nothing)
        if (!user.isEmpty()) {
            float uw = d.textWidth(user, 8.5f, Font.BOLD) + 38;
            float ux = ui.w - uw - 16;
            d.panel(ux, 14, uw, 22, 11, 0xB3140E08, Theme.LINE);
            d.circle(ux + 12, 25, 6.5f, Theme.accent());
            d.textCentered(user.substring(0, 1).toUpperCase(), ux + 12, 19.7f, 8.5f, Theme.INK, Font.BOLD);
            d.textIn(user, ux + 24, 14, 22, 8.5f, Theme.TEXT, Font.BOLD);
            if (Hammer.plus()) {
                ux -= PlusBadge.width(d, 16) + 8;
                PlusBadge.draw(d, ux, 17, 16, in);
            }
            // the chat with friends, with the number of messages not read yet
            if (pl.hammershop.client.core.Friends.enabled()) {
                int unread = Math.min(99, pl.hammershop.client.core.Chats.unread());
                float cw = unread > 0 ? 40 : 24;
                ux -= cw + 8;
                boolean hot = ui.hover(ux, 14, cw, 22);
                d.panel(ux, 14, cw, 22, 11, hot ? 0xE0241A10 : 0xB3140E08, unread > 0 || hot ? Draw.alpha(Theme.accent(), 0.6f) : Theme.LINE);
                d.icon("chat", ux + 6.5f, 19.5f, 11, unread > 0 || hot ? Theme.accentLight() : Theme.MUTED);
                if (unread > 0) d.textIn(String.valueOf(unread), ux + 22, 14, 22, 8.5f, Theme.TEXT, Font.BOLD);
                if (hot) ui.tooltip(Hammer.t("chats.title"));
                if (ui.click(ux, 14, cw, 22)) {
                    p.clickSound();
                    ChatScreen s = new ChatScreen();
                    s.parent = this;
                    Hammer.open(s);
                }
            }
        }
        d.text("Hammer Client " + Hammer.version() + "  ·  Minecraft " + p.minecraftVersion(), 12, ui.h - 15, 7.5f, Theme.DIM, Font.MEDIUM);
        d.textRight("Copyright Mojang AB. Do not distribute!", ui.w - 12, ui.h - 15, 7.5f, Theme.DIM, Font.MEDIUM);
    }

    /** One row of the main list: icon, title, subtitle; the first one is the highlighted "play" action. */
    private static boolean item(Ui ui, String id, String icon, String title, String sub, float x, float y, float w, float h, boolean primary, float delay) {
        Draw d = ui.d;
        float in = ui.enter(delay, 0.45f);
        if (in < 0.02f) return false;
        x -= (1 - in) * 18;
        boolean hot = ui.hover(x, y, w, h);
        ui.mark("menu." + id, x, y, w, h);
        float a = ui.hoverAnim("item." + id, hot);
        float grow = 5 * a;
        int textColor;
        int subColor;
        if (primary) {
            float breathe = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 1.6f) : 0.5f;
            d.shadow(x, y + 2, w + grow, h, 8 + 6 * a + 3 * breathe, Draw.alpha(Theme.accent(), (0.24f + 0.1f * breathe + 0.22f * a) * in));
            d.rgradient(x, y, w + grow, h, 9, Draw.alpha(Draw.mix(Theme.accentLight(), 0xFFFFFFFF, 0.2f * a), in), Draw.alpha(Draw.mix(Theme.accentDark(), Theme.accent(), a), in));
            Aura.sheen(ui, x, y, w + grow, h, 9, 0.8f, in);
            textColor = Draw.alpha(Theme.INK, in);
            subColor = Draw.alpha(0xFF5A2E0C, in);
        } else {
            d.panel(x, y, w + grow, h, 9, Draw.alpha(Draw.mix(0xFF17110B, 0xFF2A2017, a), 0.9f * in), Draw.alpha(Draw.mix(Theme.LINE, Theme.accent(), a), in));
            d.rrect(x, y + 8, 2.5f * a + 0.01f, h - 16, 1.2f, Draw.alpha(Theme.accent(), a * in));
            textColor = Draw.alpha(Theme.TEXT, in);
            subColor = Draw.alpha(Theme.DIM, in);
        }
        float iconBox = h - 14;
        d.rrect(x + 8, y + 7, iconBox, iconBox, 7, primary ? Draw.alpha(0xFF2A1405, 0.16f * in) : Draw.alpha(Theme.accent(), (0.12f + 0.1f * a) * in));
        d.icon(icon, x + 8 + (iconBox - 12) / 2f, y + 7 + (iconBox - 12) / 2f, 12, primary ? textColor : Draw.alpha(Theme.accent(), in));
        float tx = x + iconBox + 18;
        d.text(title, tx, y + 6.5f, 11, textColor, Font.BOLD);
        d.text(d.ellipsis(sub, w - iconBox - 44, 7.5f, Font.MEDIUM), tx, y + 20.5f, 7.5f, subColor, Font.MEDIUM);
        d.icon("right", x + w + grow - 18 + 3 * a, y + (h - 9) / 2f, 9, primary ? textColor : Draw.alpha(Theme.MUTED, (0.35f + 0.65f * a) * in));
        if (ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            return true;
        }
        return false;
    }
}
