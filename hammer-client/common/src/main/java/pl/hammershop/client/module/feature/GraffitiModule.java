package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Styles;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.PanelHeader;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.screens.SpraysScreen;
import pl.hammershop.client.ui.Ui;

/**
 * Graffiti: the key (V) sprays the picked picture on the wall the player looks at; holding it opens the picker with all
 * of them ({@link pl.hammershop.client.core.Sprays}, {@link pl.hammershop.client.screens.SpraysScreen}). Seen by the
 * players with Hammer Client for ten minutes; the block itself never changes and the game's server hears nothing.
 * Switched off, the key does nothing and nobody's graffiti is drawn or asked for.
 */
public final class GraffitiModule extends Module implements PanelHeader {
    /** The picked picture – kept next to the settings in the profile, picked on its own screen. */
    private static final String PICKED = "spray";

    private final Setting.Bool others = bool("others", true);
    private final Setting.Bool sound = bool("sound", true);

    public GraffitiModule() {
        super("graffiti", "palette", Category.GAMEPLAY, true);
    }

    /** „Graffiti innych graczy”: draw and ask for the others' ones. */
    public boolean others() {
        return enabled() && others.on();
    }

    public boolean sound() {
        return sound.on();
    }

    /** The wall of pictures above the options: one is picked here too. */
    @Override
    public float headerHeight(float width) {
        return SpraysScreen.panelHeight(width);
    }

    @Override
    public void header(Ui ui, float x, float y, float width) {
        SpraysScreen.panel(ui, x, y, width);
    }

    /** The picture picked last, or null. */
    public String picked() {
        return data().values.get(PICKED) instanceof String s ? Styles.valid(Styles.SPRAY, s) : null;
    }

    public void pick(String id) {
        if (Styles.valid(Styles.SPRAY, id) == null) return;
        data().values.put(PICKED, id);
        Hammer.config().markDirty();
    }
}
