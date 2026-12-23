package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * Tytuły nad nickiem: the small line over the name tag – „Król PvP”, „Legenda”, „Pogromca smoka”… – of the players with
 * Hammer Client, and your own in F5 ({@link pl.hammershop.client.core.Titles}). Which one is worn is picked in the launcher.
 */
public final class TitlesModule extends Module {
    private final Setting.Bool others = bool("others", true);
    private final Setting.Bool own = bool("own", true);
    private final Setting.Bool name = bool("name", true);
    private final Setting.Bool animate = bool("animate", true);

    public TitlesModule() {
        super("titles", "crown", Category.VISUAL, true);
    }

    /** „Tytuły innych graczy”. */
    public boolean others() {
        return enabled() && others.on();
    }

    /** „Mój tytuł w F5”: over your own head in third person – with or without „Mój nick pod F5”. */
    public boolean own() {
        return enabled() && own.on();
    }

    /** „Mój nick pod tytułem”: the own name tag stands under it, as the others see it. */
    public boolean ownName() {
        return own() && name.on();
    }

    /** „Animacja”: the light over the letters and the sparks. Still on the launcher's presets for weak computers. */
    public boolean animate() {
        return animate.on();
    }
}
