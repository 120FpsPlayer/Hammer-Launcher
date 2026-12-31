package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Measure;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.TextHud;

import java.util.List;

/** „Miarka”: the numbers of the tape between two blocks ({@link Measure}); nothing on the screen while it is put away. */
public final class MeasureHud extends TextHud {
    private final Setting.Color tape = color("measure_color", 0xFFFFB347, true);
    private final Setting.Bool fill = bool("measure_fill", true);
    private final Setting.Bool stacks = bool("measure_stacks", true);

    public MeasureHud() {
        super("measure", "measure", Category.GAMEPLAY, true, Anchor.MIDDLE);
    }

    @Override
    public String note() {
        return Lang.t("module.measure.note", Hammer.platform().keyName(Keys.MEASURE.id));
    }

    public int color() {
        return tape.argb();
    }

    /** The box between the corners is filled with a breath of colour. */
    public boolean fill() {
        return fill.on();
    }

    @Override
    protected void lines(Game g, boolean editor, List<String[]> out) {
        int[][] box = Measure.box();
        if (box == null) {
            if (!editor) return;
            box = new int[][] {{0, 0, 0}, {11, 4, 7}};
        }
        long n = Measure.volume(box[0], box[1]);
        out.add(line(Lang.t("measure.size"), Measure.sizes(box[0], box[1])));
        String s = stacks.on() ? Measure.stacks(n) : "";
        out.add(line(Lang.t("measure.all"), Fmt.grouped(n) + (s.isEmpty() ? "" : "  (" + s + ")")));
        out.add(line(Lang.t("measure.far"), Fmt.num(Measure.distance(box[0], box[1]), 1)));
    }
}
