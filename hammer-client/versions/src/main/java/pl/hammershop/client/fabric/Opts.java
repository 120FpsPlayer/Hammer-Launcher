package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.Options;
import net.minecraft.world.entity.HumanoidArm;
//#if MC >= 1.19
import pl.hammershop.client.fabric.mixin.OptionAccessor;
//#endif

/**
 * The game's own options read and set the same way on every version: from 1.19 each is an OptionInstance, before that
 * a plain field of Options (with a few sliders in Option).
 */
public final class Opts {
    private Opts() {
    }

    public static boolean toggleSprint(Options o) {
        //#if MC >= 1.19
        return o.toggleSprint().get();
        //#else
        return o.toggleSprint;
        //#endif
    }

    public static void setToggleSprint(Options o, boolean on) {
        //#if MC >= 1.19
        o.toggleSprint().set(on);
        //#else
        o.toggleSprint = on;
        //#endif
    }

    public static boolean toggleCrouch(Options o) {
        //#if MC >= 1.19
        return o.toggleCrouch().get();
        //#else
        return o.toggleCrouch;
        //#endif
    }

    public static void setToggleCrouch(Options o, boolean on) {
        //#if MC >= 1.19
        o.toggleCrouch().set(on);
        //#else
        o.toggleCrouch = on;
        //#endif
    }

    public static double fovEffectScale(Options o) {
        //#if MC >= 1.19
        return o.fovEffectScale().get();
        //#else
        return o.fovEffectScale;
        //#endif
    }

    public static void setFovEffectScale(Options o, double value) {
        //#if MC >= 1.19
        o.fovEffectScale().set(value);
        //#else
        o.fovEffectScale = (float) Math.max(0, Math.min(1, value));
        //#endif
    }

    public static double gamma(Options o) {
        //#if MC >= 1.19
        return o.gamma().get();
        //#else
        return o.gamma;
        //#endif
    }

    /** Brightness, also far above 100 % (fullbright): the option itself refuses values above 1, so its field is set. */
    public static void setGamma(Options o, double value) {
        //#if MC >= 1.19
        ((OptionAccessor) (Object) o.gamma()).setHammerValue(value);
        //#else
        o.gamma = value;
        //#endif
    }

    public static boolean reducedDebugInfo(Options o) {
        //#if MC >= 1.19
        return o.reducedDebugInfo().get();
        //#else
        return o.reducedDebugInfo;
        //#endif
    }

    public static HumanoidArm mainHand(Options o) {
        //#if MC >= 1.19
        return o.mainHand().get();
        //#else
        return o.mainHand;
        //#endif
    }

    /**
     * One video option the launcher asked for („Tryb laptopa”) or an FPS test tries, set as the options screen would: the frame
     * limiter and the chunk view follow at once. False when the key is not one of ours or the value is out of range.
     */
    static boolean setVideo(Minecraft mc, Options o, String key, String value) {
        //#if MC >= 1.19
        switch (key) {
            case "maxFps" -> {
                setNumber(o.framerateLimit(), Integer.parseInt(value), 10, 260);
                // the limiter itself gets the exact number too (the option's own step would make 144 a 140)
                int limit = o.framerateLimit().get();
                //#if MC >= 1.21.2
                mc.getFramerateLimitTracker().setFramerateLimit(limit);
                //#else
                mc.getWindow().setFramerateLimit(limit);
                //#endif
            }
            case "renderDistance" -> setNumber(o.renderDistance(), Integer.parseInt(value), 2, 64);
            case "simulationDistance" -> setNumber(o.simulationDistance(), Integer.parseInt(value), 5, 64);
            case "entityShadows" -> o.entityShadows().set(Boolean.parseBoolean(value));
            case "particles" -> setChoice(o.particles(), Integer.parseInt(value));
            case "vsync" -> o.enableVsync().set(Boolean.parseBoolean(value));
            case "fov" -> setNumber(o.fov(), Integer.parseInt(value), 30, 110);
            case "clouds" -> o.cloudStatus().set(clouds(value));
            case "entityDistance" -> o.entityDistanceScaling().set(Double.parseDouble(value));
            default -> {
                return false;
            }
        }
        //#else
        switch (key) {
            case "maxFps" -> {
                int n = Integer.parseInt(value);
                if (n < 10 || n > 260) return false;
                o.framerateLimit = n;
                mc.getWindow().setFramerateLimit(n);
            }
            case "renderDistance" -> {
                int n = Integer.parseInt(value);
                if (n < 2 || n > net.minecraft.client.Option.RENDER_DISTANCE.getMaxValue()) return false;
                net.minecraft.client.Option.RENDER_DISTANCE.set(o, n);
            }
            //#if MC >= 1.18
            case "simulationDistance" -> {
                int n = Integer.parseInt(value);
                if (n < 5 || n > net.minecraft.client.Option.SIMULATION_DISTANCE.getMaxValue()) return false;
                net.minecraft.client.Option.SIMULATION_DISTANCE.set(o, n);
            }
            //#endif
            case "entityShadows" -> o.entityShadows = Boolean.parseBoolean(value);
            case "particles" -> {
                int n = Integer.parseInt(value);
                if (n < 0 || n > 2) return false;
                o.particles = net.minecraft.client.ParticleStatus.byId(n);
            }
            case "vsync" -> {
                o.enableVsync = Boolean.parseBoolean(value);
                mc.getWindow().updateVsync(o.enableVsync);
            }
            case "fov" -> o.fov = Double.parseDouble(value);
            case "clouds" -> o.renderClouds = clouds(value);
            case "entityDistance" -> o.entityDistanceScaling = Float.parseFloat(value);
            default -> {
                return false;
            }
        }
        //#endif
        return true;
    }

    private static final String[] KEYS = {"maxFps", "vsync", "renderDistance", "simulationDistance", "entityShadows", "particles", "clouds", "entityDistance"};

    /** All of them as they are now. */
    static java.util.Map<String, String> now(Minecraft mc, Options o) {
        java.util.Map<String, String> out = new java.util.LinkedHashMap<>();
        for (String key : KEYS) {
            String v = video(mc, o, key);
            if (v != null) out.put(key, v);
        }
        return out;
    }

    /** The view distance the player has set, in chunks. */
    static int view(Options o) {
        //#if MC >= 1.19
        return o.renderDistance().get();
        //#else
        return o.renderDistance;
        //#endif
    }

    /** The game's own frame limit (0 = none), with VSync the screen's `hz`. */
    static int frameLimit(Options o, int hz) {
        //#if MC >= 1.19
        int most = o.framerateLimit().get();
        boolean vsync = o.enableVsync().get();
        //#else
        int most = o.framerateLimit;
        boolean vsync = o.enableVsync;
        //#endif
        if (most >= 260) most = 0;
        return vsync && hz > 0 ? most > 0 ? Math.min(most, hz) : hz : most;
    }

    /** What one of those options is now, in the words {@link #setVideo} takes; null: not one of ours. */
    static String video(Minecraft mc, Options o, String key) {
        //#if MC >= 1.19
        return switch (key) {
            case "maxFps" -> String.valueOf(o.framerateLimit().get());
            case "renderDistance" -> String.valueOf(o.renderDistance().get());
            case "simulationDistance" -> String.valueOf(o.simulationDistance().get());
            case "entityShadows" -> String.valueOf(o.entityShadows().get());
            case "particles" -> String.valueOf(((Enum<?>) o.particles().get()).ordinal());
            case "vsync" -> String.valueOf(o.enableVsync().get());
            case "fov" -> String.valueOf(o.fov().get());
            case "clouds" -> ((Enum<?>) o.cloudStatus().get()).name().toLowerCase(java.util.Locale.ROOT);
            case "entityDistance" -> String.valueOf(o.entityDistanceScaling().get());
            default -> null;
        };
        //#else
        return switch (key) {
            case "maxFps" -> String.valueOf(o.framerateLimit);
            case "renderDistance" -> String.valueOf(o.renderDistance);
            //#if MC >= 1.18
            case "simulationDistance" -> String.valueOf(o.simulationDistance);
            //#endif
            case "entityShadows" -> String.valueOf(o.entityShadows);
            case "particles" -> String.valueOf(o.particles.ordinal());
            case "vsync" -> String.valueOf(o.enableVsync);
            case "fov" -> String.valueOf(o.fov);
            case "clouds" -> o.renderClouds.name().toLowerCase(java.util.Locale.ROOT);
            case "entityDistance" -> String.valueOf(o.entityDistanceScaling);
            default -> null;
        };
        //#endif
    }

    private static net.minecraft.client.CloudStatus clouds(String value) {
        return net.minecraft.client.CloudStatus.valueOf(value.toUpperCase(java.util.Locale.ROOT));
    }

    /**
     * A whole-number option: set as the options screen would (the game follows at once). A value this game does not
     * take (a view distance above its limit) leaves the option as it was. The frame limit lives on a grid of tens
     * there – a value between two steps (144, 165) is then put in exactly, so the file keeps the player's own number.
     */
    //#if MC >= 1.19
    private static void setNumber(net.minecraft.client.OptionInstance<Integer> option, int value, int min, int max) {
        if (value < min || value > max) return;
        int before = option.get();
        option.set(value);
        int now = option.get();
        if (now == value) return;
        boolean sameStep = now == value / 10 * 10; // (only the frame limit rounds; the others take a value or refuse it)
        ((OptionAccessor) (Object) option).setHammerValue(sameStep ? value : before);
    }

    /** An option that is one of a few choices, by its number in options.txt (particles: 0 all, 1 decreased, 2 minimal). */
    @SuppressWarnings({"unchecked", "rawtypes"})
    private static void setChoice(net.minecraft.client.OptionInstance option, int index) {
        Object current = option.get();
        Object[] all = current == null ? null : current.getClass().getEnumConstants();
        if (all != null && index >= 0 && index < all.length) option.set(all[index]);
    }
    //#endif
}
