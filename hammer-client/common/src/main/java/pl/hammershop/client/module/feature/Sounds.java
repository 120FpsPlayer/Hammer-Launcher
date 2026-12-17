package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * Separate volumes for the sounds that get in the way: footsteps, explosions, rain and thunder, other players (hits,
 * eating …) and music. 100% = as the game plays them; the game's own sliders still apply on top.
 */
public final class Sounds extends Module {
    private final Setting.Slider steps = slider("sound_steps", 1f, 0f, 1f, 0.05f, "%");
    private final Setting.Slider explosions = slider("sound_explosions", 1f, 0f, 1f, 0.05f, "%");
    private final Setting.Slider rain = slider("sound_rain", 1f, 0f, 1f, 0.05f, "%");
    private final Setting.Slider players = slider("sound_players", 1f, 0f, 1f, 0.05f, "%");
    private final Setting.Slider music = slider("sound_music", 1f, 0f, 1f, 0.05f, "%");

    public Sounds() {
        super("sounds", "volume", Category.GAMEPLAY, false);
    }

    /** How loud a sound (`path` like "entity.generic.explode", `source` like "player") is played, 1 = unchanged. */
    public float volume(String path, String source) {
        return switch (kind(path, source)) {
            case STEPS -> steps.value();
            case EXPLOSIONS -> explosions.value();
            case RAIN -> rain.value();
            case PLAYERS -> players.value();
            case MUSIC -> music.value();
            default -> 1f;
        };
    }

    static final int OTHER = 0, STEPS = 1, EXPLOSIONS = 2, RAIN = 3, PLAYERS = 4, MUSIC = 5;

    /** Which slider a sound belongs to (names of 1.9+ and of 1.8: „step.grass”, „ambient.weather.rain”). */
    static int kind(String path, String source) {
        if (path == null) path = "";
        if (path.endsWith(".step") || path.contains(".step.") || path.endsWith("_step") || path.startsWith("step.")) return STEPS;
        if (path.contains("explode") || path.contains("explosion") || path.equals("entity.tnt.primed") || path.equals("game.tnt.primed")) return EXPLOSIONS;
        if (path.startsWith("weather.") || path.startsWith("ambient.weather.") || path.contains("lightning_bolt")) return RAIN;
        if ("music".equals(source) || "record".equals(source) || path.startsWith("music.") || path.startsWith("music_disc.")) return MUSIC;
        if ("player".equals(source) || "players".equals(source)) return PLAYERS;
        return OTHER;
    }
}
