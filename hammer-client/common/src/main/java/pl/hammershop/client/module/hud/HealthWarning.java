package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;

/** A pulsing warning – a banner and a soft red vignette – when your health drops below the limit you set. */
public final class HealthWarning extends HudModule {
    private final Setting.Slider hearts = slider("hearts", 3f, 1f, 8f, 0.5f, "");
    private final Setting.Bool vignette = bool("warn_vignette", true);
    private final Setting.Bool sound = bool("warn_sound", false);
    private final ExtraHuds.Rising rising = new ExtraHuds.Rising();

    public HealthWarning() {
        super("lowhealth", "heart", Category.GAMEPLAY, false, Anchor.BOTTOM_CENTER);
        order = 1;
    }

    private boolean low(Game g) {
        float hp = g.health();
        return g.inWorld() && hp > 0 && hp <= hearts.value() * 2f;
    }

    @Override
    public void tick() {
        if (rising.now(low(Hammer.game())) && sound.on()) Hammer.platform().softSound(0);
    }

    /** How strong the red vignette is right now, 0–1 (0 = none): stronger the fewer hearts are left. */
    public float vignette(Game g) {
        if (!vignette.on() || !low(g)) return 0f;
        return 0.45f + 0.4f * (1f - g.health() / Math.max(1f, hearts.value() * 2f));
    }

    @Override
    protected void draw(HudCanvas c) {
        float hp = c.game.health();
        boolean low = low(c.game);
        if (!low && !c.editor) return;
        String text = Lang.t("hud.low_health", Fmt.num((low ? hp : 5f) / 2f, 1));
        float pulse = 0.7f + 0.3f * (float) Math.sin(System.currentTimeMillis() / 140.0);
        float w = c.textWidth(text) + 22;
        c.d.rrect(0, 0, w, 14, 3, 0xA0400808);
        c.d.icon("heart", 4, 2.5f, 9, Draw.alpha(0xFFFF6B6B, pulse));
        c.text(text, 17, 3, Draw.alpha(0xFFFFE0E0, pulse), true);
        c.size(w, 14);
    }
}
