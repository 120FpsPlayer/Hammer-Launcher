package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.PanelHeader;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.screens.MovesPanel;
import pl.hammershop.client.ui.Ui;

/**
 * „Chód i poza”: how the players with Hammer Client walk and stand ({@link pl.hammershop.client.core.Movers}) – a ninja, a
 * king, a zombie, arms crossed… – and yours in F5. Which ones are worn is picked in the launcher (Szafa → Styl); the panel
 * shows them moving.
 */
public final class MovesModule extends Module implements PanelHeader {
    private final Setting.Bool others = bool("others", true);
    private final Setting.Bool own = bool("own", true);
    private final Setting.Bool jump = bool("jump", true);

    public MovesModule() {
        super("moves", "steps", Category.VISUAL, true);
    }

    /** „Chód i pozy innych graczy”. */
    public boolean others() {
        return enabled() && others.on();
    }

    /** „Mój chód i moja poza”: on your own figure in third person and in the inventory (others see them all the same). */
    public boolean own() {
        return enabled() && own.on();
    }

    /** „Animacja skoku”: the one jump of everybody with Hammer Client. */
    public boolean jump() {
        return enabled() && jump.on();
    }

    @Override
    public float headerHeight(float width) {
        return MovesPanel.HEIGHT;
    }

    @Override
    public void header(Ui ui, float x, float y, float width) {
        MovesPanel.draw(ui, x, y, width);
    }
}
