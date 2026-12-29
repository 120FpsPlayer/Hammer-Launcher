package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Moods;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.PanelHeader;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

import java.util.Map;

/**
 * „Klimaty”: one click gives the whole world a mood ({@link Moods}) – it sets Niebo, Mgła, Cząsteczki otoczenia, Pora
 * dnia, Filtr kolorów and Siatka together and adds the mood's own specks in the air. Picked from picture tiles in the
 * module panel. What those modules were set to before is kept with this module's settings (per profile) and given
 * back exactly by „Wyłącz klimat” or the module's switch. Free; a Hammer+ sky or particle kind in a mood is used only
 * by a player who has it, everyone else gets the nearest free one.
 */
public final class MoodsModule extends FxModules.Effect implements PanelHeader {
    /** Kept next to the settings (not a setting: „reset” leaves it alone): what the mood changed, to give back. */
    public static final String BACKUP = "backup";
    /** The picture atlas (textures/moods.png): tiles in the order of {@link Moods#IDS}. */
    public static final int TILE_W = 192, TILE_H = 108, COLS = 5;

    private final Setting.Choice mood = choice("mood", 1, Moods.IDS);
    private final Setting.Slider specks = slider("mood_specks", 1f, 0f, 2f, 0.25f, "x");
    private final boolean filters;

    /** filters: this game version can run the colour filter (a mood that is nothing without it is not offered otherwise). */
    public MoodsModule(boolean filters) {
        super("moods", "palette", Category.WORLD);
        this.filters = filters;
        mood.shown = () -> false; // the pictures are the choice
    }

    private final Moods.Target target = new Moods.Target() {
        @Override
        public boolean present(String module) {
            return Modules.byId(module) != null;
        }

        @Override
        public Boolean enabledRaw(String module) {
            return Modules.byId(module).data().enabled;
        }

        @Override
        public boolean enabled(String module) {
            return Modules.byId(module).enabled();
        }

        @Override
        public void setEnabled(String module, boolean on) {
            Modules.byId(module).setEnabled(on);
        }

        @Override
        public void restoreEnabled(String module, Boolean raw) {
            Module m = Modules.byId(module);
            boolean before = m.enabled();
            m.data().enabled = raw;
            boolean after = m.enabled();
            if (after == before) return;
            if (after) m.onEnable();
            else m.onDisable();
        }

        @Override
        public Map<String, Object> values(String module) {
            return Modules.byId(module).data().values;
        }

        @Override
        public boolean locked(String module, String key, String option) {
            for (Setting<?> s : Modules.byId(module).settings) {
                if (!s.id.equals(key) || !(s instanceof Setting.Choice c)) continue;
                for (int i = 0; i < c.options.length; i++) if (c.options[i].equals(option)) return c.locked(i);
            }
            return false;
        }
    };

    /** This mood can be picked on this game version. */
    public boolean offered(int index) {
        return index >= 0 && index < Moods.ALL.length && (filters || !Moods.ALL[index].needsFilter);
    }

    /** The picked mood (also while the module is off). */
    public int picked() {
        int i = mood.get();
        if (offered(i)) return i;
        for (int k = 0; k < Moods.ALL.length; k++) if (offered(k)) return k;
        return 0;
    }

    /** The mood that is on now, or null. */
    public Moods.Mood current() {
        return enabled() ? Moods.ALL[picked()] : null;
    }

    /** „Drobinki klimatu”, 0 … 2. */
    public float specks() {
        return specks.value();
    }

    /** Switching the module on puts the picked mood on; switching it off gives everything back. */
    @Override
    public void setEnabled(boolean on) {
        if (on == enabled()) return;
        if (on) {
            super.setEnabled(true);
            put(picked());
        } else {
            giveBack();
            super.setEnabled(false);
        }
    }

    /** Picks a mood and puts it on. */
    public void pick(int index) {
        if (!offered(index)) return;
        mood.set(index);
        if (!enabled()) super.setEnabled(true);
        put(index);
    }

    /** A mood's settings are waiting to be given back. */
    public boolean holdsBackup() {
        return data().values.get(BACKUP) instanceof Map<?, ?>;
    }

    /**
     * Whether `module` runs only because of the mood that is on now: the player themselves has it off, and „Wyłącz klimat”
     * switches it off again. („Tryb turbo” must not switch it on later as if it had been the player's.)
     */
    public boolean lent(String module) {
        if (!enabled() || !(data().values.get(BACKUP) instanceof Map<?, ?> all) || !(all.get(module) instanceof Map<?, ?> one)) return false;
        Module m = Modules.byId(module);
        return m != null && !(one.get("on") instanceof Boolean on ? on : m.onByDefault());
    }

    private void put(int index) {
        // the first mood remembers the player's own settings; going from one mood to another keeps them
        if (!holdsBackup()) data().values.put(BACKUP, Moods.backup(target));
        Moods.apply(target, index);
        changed();
    }

    private void giveBack() {
        Object backup = data().values.remove(BACKUP);
        if (backup instanceof Map<?, ?> map) Moods.restore(target, map);
        changed();
    }

    /** Every module reads its settings again, and the profile is saved. */
    private void changed() {
        specks.set(specks.get());
    }

    @Override
    public void launcherGraphics(String preset) {
        if (FxModules.weakPreset(this, preset) && specks.value() > 0.5f) specks.set(0.5f);
    }

    // ───────────── the picture tiles in the module panel ─────────────

    private static final float GAP = 6, LABEL = 15, OFF_H = 26;

    private static int columns(float w) {
        return w >= 400 ? 5 : w >= 300 ? 4 : 3; // five across in the usual panel: all ten moods without scrolling
    }

    private int shownMoods() {
        int n = 0;
        for (int i = 0; i < Moods.ALL.length; i++) if (offered(i)) n++;
        return n;
    }

    @Override
    public float headerHeight(float w) {
        int cols = columns(w);
        float tileW = (w - GAP * (cols - 1)) / cols;
        int rows = (shownMoods() + cols - 1) / cols;
        return OFF_H + 8 + rows * (tileW * 9f / 16f + LABEL) + (rows - 1) * GAP;
    }

    @Override
    public void header(Ui ui, float x, float y, float w) {
        Draw d = ui.d;
        boolean on = enabled();
        if (ui.button("moods.off", Hammer.t("moods.off"), "close", x, y, w, OFF_H, Ui.Style.SECONDARY, on)) setEnabled(false);
        y += OFF_H + 8;
        int cols = columns(w);
        float tileW = (w - GAP * (cols - 1)) / cols, imgH = tileW * 9f / 16f;
        int texW = TILE_W * COLS, texH = TILE_H * ((Moods.ALL.length + COLS - 1) / COLS);
        int picked = on ? picked() : -1, slot = 0;
        for (int i = 0; i < Moods.ALL.length; i++) {
            if (!offered(i)) continue;
            float tx = x + (slot % cols) * (tileW + GAP), ty = y + (slot / cols) * (imgH + LABEL + GAP);
            slot++;
            boolean hot = ui.hover(tx, ty, tileW, imgH + LABEL), active = i == picked;
            d.rrect(tx, ty, tileW, imgH + LABEL, 8, Draw.alpha(active ? Theme.accent() : 0xFFFFFFFF, active ? 0.16f : hot ? 0.07f : 0.03f));
            d.region("moods", texW, texH, (i % COLS) * TILE_W, (i / COLS) * TILE_H, TILE_W, TILE_H, tx + 2, ty + 2, tileW - 4, imgH - 2, 0xFFFFFFFF);
            if (hot) d.fill(tx + 2, ty + 2, tileW - 4, imgH - 2, 0x14FFFFFF);
            if (active) {
                d.frame(tx, ty, tileW, imgH + LABEL, 8, 1.5f, Theme.accent());
                d.glow(tx + tileW / 2f, ty + imgH / 2f, tileW * 0.55f, Draw.alpha(Theme.accent(), 0.12f));
            }
            d.textCentered(d.ellipsis(Hammer.t("option." + Moods.IDS[i]), tileW - 8, 7.5f, Font.MEDIUM), tx + tileW / 2f, ty + imgH + 3, 7.5f, active ? Theme.accentLight() : Theme.TEXT, Font.MEDIUM);
            if (ui.click(tx, ty, tileW, imgH + LABEL)) {
                pick(i);
                Hammer.platform().clickSound();
            }
        }
    }
}
