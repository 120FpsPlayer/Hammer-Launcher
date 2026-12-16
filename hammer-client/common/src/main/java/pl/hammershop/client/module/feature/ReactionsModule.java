package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * Reakcje: the reactions key (Z) opens a small wheel of eight – GG, a heart, a laugh, a thumb up, wow, sad, fire and
 * the hammer. The one picked pops up over the player's head for about three seconds, for the Hammer Client players
 * around (Hammer's website passes it on); in first person a small echo shows on the player's own screen. Nothing goes
 * to the chat or to the game's server. Switched off, the key does nothing and nobody's reactions are drawn.
 */
public final class ReactionsModule extends Module {
    private final Setting.Bool others = bool("others", true);
    private final Setting.Bool echo = bool("echo", true);

    public ReactionsModule() {
        super("reactions", "heart", Category.GAMEPLAY, true);
    }

    /** „Reakcje innych graczy”: draw the reactions over other players' heads. */
    public boolean others() {
        return enabled() && others.on();
    }

    /** The player's own reaction as a small echo on their screen while in first person. */
    public boolean echo() {
        return enabled() && echo.on();
    }
}
