package pl.hammershop.client.module.feature;

import pl.hammershop.client.core.AmbientParticles;
import pl.hammershop.client.core.Landing;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/** Effects in the world that only you see: the landing wave, ambient particles and block animations. */
public final class Effects {
    private Effects() {
    }

    /** „Fala przy lądowaniu”: a ring of particles runs out from your feet after a fall. */
    public static final class LandingWave extends Module {
        private final Setting.Choice style = choice("wave_style", 0, Landing.STYLES);
        private final Setting.Slider height = slider("wave_height", 2f, 1f, 8f, 0.5f, "");

        public LandingWave() {
            super("landingwave", "wave", Category.VISUAL, false);
            style.premiumFrom = Landing.FREE;
        }

        public int style() {
            return Math.max(0, Math.min(Landing.STYLES.length - 1, style.get()));
        }

        /** The smallest fall (blocks) that makes a wave. */
        public float minFall() {
            return height.value();
        }
    }

    /** „Cząsteczki otoczenia”: fireflies, specks in the sun, leaves, snow … in the air around you. */
    public static final class Ambience extends Module {
        private final Setting.Choice kind = choice("amb_kind", 0, AmbientParticles.MODES);
        private final Setting.Slider density = slider("amb_density", 1f, 0.25f, 3f, 0.25f, "x");

        public Ambience() {
            super("ambience", "leaf", Category.VISUAL, false);
            kind.premiumFrom = AmbientParticles.FREE;
        }

        public int kind() {
            return Math.max(0, Math.min(AmbientParticles.MODES.length - 1, kind.get()));
        }

        public float density() {
            return density.value();
        }
    }

    /** „Animacje bloków”: a broken block shrinks and fades, a placed one flashes and an outline springs out. */
    public static final class BlockAnimations extends Module {
        private final Setting.Bool onBreak = bool("anim_break", true);
        private final Setting.Bool onPlace = bool("anim_place", true);
        private final Setting.Bool specks = bool("anim_specks", true);
        private final Setting.Slider speed = slider("anim_speed", 1f, 0.5f, 2f, 0.1f, "x");

        public BlockAnimations() {
            super("blockanims", "blocks", Category.VISUAL, false);
        }

        public boolean onBreak() {
            return onBreak.on();
        }

        public boolean onPlace() {
            return onPlace.on();
        }

        /** Specks in the block's colour fly off a placed block. */
        public boolean specks() {
            return specks.on();
        }

        public float speed() {
            return speed.value();
        }
    }
}
