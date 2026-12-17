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

    //#if MC < 1.19
    /**
     * One video option the launcher asked for („Tryb laptopa”), set as the options screen would: the frame limiter
     * and the chunk view follow at once. False when the key is not one of ours or the value is out of range.
     */
    static boolean setVideo(Minecraft mc, Options o, String key, String value) {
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
            default -> {
                return false;
            }
        }
        return true;
    }
    //#endif
}
