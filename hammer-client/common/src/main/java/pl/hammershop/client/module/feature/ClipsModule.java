package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/** „Klipy”: a key saves the last seconds of the game as a video ({@link pl.hammershop.client.core.Clips}; the launcher records). */
public final class ClipsModule extends Module {
    private final Setting.Bool kill = bool("clips_kill", false);
    private final Setting.Bool death = bool("clips_death", false);

    public ClipsModule() {
        super("clips", "video", Category.GAMEPLAY, true);
    }

    @Override
    public String note() {
        return Lang.t("module.clips.note", Hammer.platform().keyName(Keys.CLIP.id));
    }

    /** Save by itself after this ("kill": a player beaten, "death": the own one)? */
    public boolean wants(String what) {
        return what.equals("kill") ? kill.on() : what.equals("death") && death.on();
    }
}
