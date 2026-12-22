package pl.hammershop.client.module;

import pl.hammershop.client.ui.Ui;

/**
 * A module that draws something of its own above its options in the module panel (the picture tiles of „Klimaty”).
 * The panel leaves `headerHeight` of room at the top of the options and calls `header` there.
 */
public interface PanelHeader {
    float headerHeight(float width);

    void header(Ui ui, float x, float y, float width);
}
