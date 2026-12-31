package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Plans;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/** „Hologram budowli”: a plan from a file shown in the world as see-through blocks – the player sets each of them ({@link Plans}). */
public final class PlanModule extends Module {
    private final Setting.Slider strength = slider("plan_strength", 0.6f, 0.25f, 0.95f, 0.05f, "%");
    private final Setting.Slider range = slider("plan_range", 48, 16, 96, 8, " bl");
    private final Setting.Bool wrong = bool("plan_wrong", true);
    private final Setting.Bool frame = bool("plan_frame", true);

    public PlanModule() {
        super("plans", "plan", Category.GAMEPLAY, true);
    }

    @Override
    public String note() {
        return Lang.t("module.plans.note", Hammer.platform().keyName(Keys.MEASURE.id));
    }

    public float strength() {
        return strength.value();
    }

    public int range() {
        return Math.round(range.value());
    }

    /** A red frame round a block that is not the plan's. */
    public boolean wrong() {
        return wrong.on();
    }

    /** The box of the whole building. */
    public boolean frame() {
        return frame.on();
    }
}
