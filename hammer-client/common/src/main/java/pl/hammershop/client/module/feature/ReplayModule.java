package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/** „Powtórki”: the last seconds once more, seen from every side ({@link pl.hammershop.client.core.Replay}). */
public final class ReplayModule extends Module {
    private final Setting.Slider seconds = slider("replay_seconds", 20, 10, 40, 5, "s");
    private final Setting.Bool hint = bool("replay_hint", true);

    public ReplayModule() {
        super("replay", "replay", Category.COMBAT, true);
    }

    @Override
    public String note() {
        return Lang.t("module.replay.note", Hammer.platform().keyName(Keys.REPLAY.id));
    }

    public int seconds() {
        return Math.round(seconds.value());
    }

    /** After a kill and an own death a short line says that it can be watched. */
    public boolean hint() {
        return hint.on();
    }
}
