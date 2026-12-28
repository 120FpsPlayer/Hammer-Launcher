package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.hud.InfoHuds;
import pl.hammershop.client.module.hud.Keystrokes;
import pl.hammershop.client.module.hud.MusicHuds;
import pl.hammershop.client.module.hud.TargetHud;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

/**
 * „Styl szkła”, beside the window: a few real parts of the HUD with sample content, standing right over the world – so what
 * is moved on the left is seen at once on the very thing it changes.
 */
final class GlassSamples {
    /** Copies of the real modules: they read the same settings, but what they show here never gets onto the real HUD. */
    private static HudModule[] shown;

    private static HudModule[] shown() {
        if (shown == null) shown = new HudModule[] {new InfoHuds.Fps(), new InfoHuds.Ping(), new InfoHuds.Coords(), new TargetHud(), new MusicHuds.NowPlaying(), new Keystrokes()};
        return shown;
    }

    private GlassSamples() {
    }

    static void draw(Ui ui, float x, float py, float w, float ph, float in) {
        Draw d = ui.d;
        d.textCentered(Hammer.t("glass.sample"), x + w / 2f, py + 15.5f, 8.2f, Draw.alpha(0xFF12060E, 0.5f * in), Font.BOLD);
        d.textCentered(Hammer.t("glass.sample"), x + w / 2f, py + 15, 8.2f, Draw.alpha(Theme.TEXT, 0.92f * in), Font.BOLD);
        float y = py + 34, end = py + ph - 8;
        for (HudModule hud : shown()) {
            HudCanvas c = new HudCanvas(d, Hammer.game(), Hammer.platform(), true, "hammer".equals(Hammer.config().hudFont));
            float wide = hud.w; // as it drew itself in the frame before
            float room = Math.min(1f, (w - 8) / Math.max(1f, wide));
            float bob = Hammer.animations() ? (float) Math.sin(ui.time * 0.9f + hud.id.hashCode() % 7) * 1.4f : 0f;
            int[] mark = d.mark();
            d.push();
            try {
                d.translate(x + (w - wide * room) / 2f, y + bob);
                d.scale(room);
                hud.render(c);
                d.pop();
            } catch (RuntimeException e) {
                d.rewind(mark);
            }
            if (hud.h <= 0) continue;
            y += hud.h * room + 12;
            if (y > end - 30) break;
        }
    }
}
