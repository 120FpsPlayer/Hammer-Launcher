package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;

import java.util.ArrayList;
import java.util.List;

/**
 * „Cel” – who you are aiming at: the face, the name, the health, how far it is and what it wears and holds. Only what the
 * game shows on that player anyway (nothing of how worn out or enchanted the armour is, nothing of the inventory, nobody
 * who is invisible). Stays for a moment after you look away.
 */
public final class TargetHud extends HudModule {
    private final Setting.Bool head = bool("target_head", true);
    private final Setting.Bool health = bool("target_health", true);
    private final Setting.Bool gear = bool("target_gear", true);
    private final Setting.Bool distance = bool("distance", true);
    private final Setting.Bool combo = bool("target_combo", false);
    private final Setting.Bool onlyPlayers = bool("only_players", false);
    private final Setting.Bool background = bool("background", true);
    private final Setting.Color backgroundColor = color("background_color", 0x90000000, false);

    private static final long STAYS = 1500, FADES = 500;

    private Game.Target last;
    private Game.Seen look;
    private long seen;
    private float shown = 1f; // health share the light bar is still at after a hit
    private long frame;

    public TargetHud() {
        super("target", "target", false, Anchor.TOP_CENTER);
        also = Category.COMBAT;
        order = 5;
    }

    @Override
    protected void draw(HudCanvas c) {
        Game.Target t = c.game.target();
        if (t != null && onlyPlayers.on() && !t.player()) t = null;
        long now = System.currentTimeMillis();
        float dt = Math.max(0, Math.min(200, now - frame)) / 1000f;
        frame = now;
        if (t != null) {
            if (last == null || !last.name().equals(t.name())) shown = share(t);
            last = t;
            look = c.game.seen();
            seen = now;
        } else if (c.editor) {
            last = new Game.Target(Lang.t("hud.sample_target"), 14f, 20f, 2.8, true);
            look = new Game.Seen(null, false, c.game.equipment());
            seen = now;
        } else if (last == null || now - seen > STAYS) {
            last = null;
            look = null;
            return;
        }
        t = last;
        float fade = c.editor ? 1f : Math.min(1f, Math.max(0f, (STAYS - (now - seen)) / (float) FADES));
        float share = share(t);
        if (share > shown) shown = share;
        else shown = Math.max(share, shown - Math.max(0.12f, (shown - share) * 2.4f) * dt);

        boolean hp = health.on(), face = head.on() && (t.player() || look != null && look.skin() != null);
        List<Game.Item> worn = new ArrayList<>(6);
        if (gear.on() && look != null) for (Game.Item i : look.worn()) if (!i.empty()) worn.add(i);
        String far = distance.on() ? Fmt.num((float) t.distance(), 1) + " m" : "";
        int hits = combo.on() ? c.editor ? 3 : Hammer.stats().combo() : 0;
        String streak = hits >= 2 ? "×" + hits : "";
        String points = hp ? Fmt.num(Math.max(0f, t.health()), 1) : "";

        final float pad = 6.5f, name = 8.6f;
        boolean third = !worn.isEmpty() || hp;
        float h = 2 * pad + 8.5f + (hp ? 8.6f : 0) + (third ? 13 : 0);
        if (face) h = Math.max(h, 2 * pad + 26);
        float side = h - 2 * pad, x = face ? pad + side + 6.5f : pad + 1;
        float top = c.boldWidth(t.name(), name) + (far.isEmpty() ? 0 : c.textWidth(far) + 9) + (streak.isEmpty() ? 0 : c.boldWidth(streak, 8) + 9);
        float low = worn.size() * 12.5f + (points.isEmpty() ? 0 : c.boldWidth(points, 7.6f) + 12);
        float room = Math.max(84, Math.max(top, low)), w = x + room + pad + 1;
        if (background.on()) c.plate(0, 0, w, h, backgroundColor.get(), fade);
        Draw d = c.d;

        if (face) face(d, pad, pad, side, fade);

        float y = pad + 0.6f, right = x + room;
        c.bold(t.name(), x, y, name, Draw.alpha(0xFFFFFFFF, fade), true);
        if (!far.isEmpty()) {
            c.text(far, right - c.textWidth(far), y + 0.4f, Draw.alpha(Glass.on() ? 0xDCFFF0E0 : 0xFFFFC27E, fade), true);
            right -= c.textWidth(far) + 7;
        }
        if (!streak.isEmpty()) c.bold(streak, right - c.boldWidth(streak, 8), y + 0.3f, 8, Draw.alpha(Theme.accentLight(), fade), true);
        y += 11.6f;

        if (hp) {
            // the accent while it is well, amber under a half, red under a quarter
            int c1 = share > 0.5f ? Theme.accent() : share > 0.25f ? 0xFFF5A524 : 0xFFE5484D, c2 = share > 0.5f ? Draw.mix(Theme.accentLight(), 0xFFFFF0B0, 0.45f) : share > 0.25f ? 0xFFFFD36B : 0xFFFF8A7A;
            d.rrect(x, y, room, 4.4f, 2.2f, Draw.alpha(0xFF120810, 0.42f * fade));
            if (shown > share + 0.004f) d.rrect(x, y, Math.max(4.4f, room * Math.min(1f, shown)), 4.4f, 2.2f, Draw.alpha(0xFFFFFFFF, 0.6f * fade));
            if (share > 0) {
                float fill = Math.max(4.4f, room * share);
                d.shadow(x, y, fill, 4.4f, 4.5f, Draw.alpha(c1, 0.45f * fade));
                d.hgradient(x, y, fill, 4.4f, 2.2f, Draw.alpha(c1, fade), Draw.alpha(c2, fade));
            }
            y += 8.6f;
        }
        for (int i = 0; i < worn.size(); i++) gear(d, worn.get(i), x + i * 12.5f, y, fade);
        if (!points.isEmpty()) {
            float px = x + room - c.boldWidth(points, 7.6f);
            c.bold(points, px, y + 2.2f, 7.6f, Draw.alpha(0xFFFFFFFF, fade), true);
            d.icon("heart", px - 9, y + 2, 7, Draw.alpha(0xFFFF7A7A, fade));
        }
        c.size(w, h);
    }

    /** The face as the skin has it, with the hat over it; a sample without a skin gets the hammer. */
    private void face(Draw d, float x, float y, float side, float fade) {
        float r = Glass.on() ? Glass.round(side * 0.2f) : 3;
        int tone = Draw.alpha(0xFFFFFFFF, fade);
        d.shadow(x, y, side, side, 4, Draw.alpha(0xFF14081E, 0.45f * fade));
        if (look == null || look.skin() == null) {
            d.rgradient(x, y, side, side, r, Draw.alpha(0xFF3A2416, fade), Draw.alpha(0xFF1D110A, fade));
            d.logo(x + side * 0.12f, y + side * 0.12f, side * 0.76f, tone);
        } else {
            d.picture(look.skin(), x, y, side, side, r, 8 / 64f, 8 / 64f, 16 / 64f, 16 / 64f, tone);
            if (look.hat()) d.picture(look.skin(), x, y, side, side, r, 40 / 64f, 8 / 64f, 48 / 64f, 16 / 64f, tone);
        }
        d.frame(x, y, side, side, r, Math.max(d.pixel(), 0.5f), Draw.alpha(0xFFFFFFFF, 0.42f * fade));
    }

    /** One worn or held thing in a small slot. */
    private void gear(Draw d, Game.Item item, float x, float y, float fade) {
        if (Glass.on()) Glass.tile(d, x, y, 11.2f, 11.2f, 3.2f, 0.35f, 0, fade);
        else d.rrect(x, y, 11.2f, 11.2f, 2, Draw.alpha(0xFFFFFFFF, 0.14f * fade));
        if (fade < 0.35f) return; // (the game draws its items solid or not at all)
        d.push();
        d.translate(x + 1f, y + 1f);
        d.scale(9.2f / 16f);
        d.g.item(item.handle(), 0, 0);
        d.pop();
    }

    private static float share(Game.Target t) {
        return t.maxHealth() <= 0 ? 0f : Math.max(0f, Math.min(1f, t.health() / t.maxHealth()));
    }
}
