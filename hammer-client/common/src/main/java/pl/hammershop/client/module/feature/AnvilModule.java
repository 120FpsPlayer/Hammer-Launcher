package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * „Pomocnik kowadła”: beside the open anvil the cheapest order for the books one has ({@link pl.hammershop.client.core.Anvil}), and under every
 * enchantment in a tooltip a line that says what it does. It only tells – every item is moved by the player.
 */
public final class AnvilModule extends Module {
    private final Setting.Bool plan = bool("anvil_plan", true);
    private final Setting.Bool tips = bool("anvil_tips", true);
    private final Setting.Bool always = bool("anvil_tips_always", false);

    public AnvilModule() {
        super("anvil", "anvil", Category.GAMEPLAY, true);
        always.shown = tips::on;
    }

    public boolean plan() {
        return plan.on();
    }

    /** What an enchantment does is written under it – on books always, on other items with Shift held (or always). */
    public boolean tips(boolean book, boolean shift) {
        return tips.on() && (book || shift || always.on());
    }
}
