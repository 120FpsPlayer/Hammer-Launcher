package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * Emotki: hold the emote key (H) for the wheel, point at an emote, let go – the player nods, waves, dances, flosses… (a few
 * for everyone, the rest with Hammer+; the mouse wheel turns the pages).
 * Players with Hammer Client around see it too. The camera turns to the front for the emote (and back after it).
 */
public final class EmotesModule extends Module {
    private final Setting.Bool camera = bool("camera", true);
    private final Setting.Bool others = bool("others", true);
    private final Setting.Bool duo = bool("duo", true);
    private final Setting.Bool petdance = bool("petdance", true);
    private final Setting.Bool pettricks = bool("pettricks", true);
    private final Setting.Bool petnames = bool("petnames", true);

    public EmotesModule() {
        super("emotes", "emote", Category.GAMEPLAY, true);
    }

    /** Turn the camera to the front while your emote plays (when it was in first person). */
    public boolean camera() {
        return enabled() && camera.on();
    }

    /** Show the emotes of other players. */
    public boolean others() {
        return enabled() && others.on();
    }

    /** „Zaproszenia do emotek w duecie”: invites from other players are shown (off: never). */
    public boolean duoInvites() {
        return enabled() && duo.on();
    }

    /** „Mój zwierzak tańczy ze mną”: the player's own pet joins in with their dancing emotes. */
    public boolean petDances() {
        return enabled() && petdance.on();
    }

    /** „Sztuczki innych zwierzaków”: other players' pets do tricks and dance along here too. */
    public boolean petTricks() {
        return enabled() && pettricks.on();
    }

    /** „Imiona innych zwierzaków”: the names other players gave their pets stand over them (also with the emotes switched off). */
    public boolean petNames() {
        return petnames.on();
    }
}
