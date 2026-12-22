package pl.hammershop.client.preview;

import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.GameOption;
import pl.hammershop.client.api.Platform.GameScreen;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.DoubleFunction;

/** The game's options for the previews and tests: values in memory, with the words the game itself would write. */
public class FakeOptions implements Platform.GameOptions {
    public final Map<String, GameOption> values = new LinkedHashMap<>();
    private final Map<String, DoubleFunction<String>> texts = new HashMap<>();
    /** What the screen did: "set:fov=0.5", "open:VIDEO", "save". */
    public final List<String> calls = new ArrayList<>();
    public final Set<GameScreen> screens = EnumSet.allOf(GameScreen.class);
    private final boolean en;

    public FakeOptions(boolean english) {
        en = english;
    }

    private String w(String pl, String english) {
        return en ? english : pl;
    }

    public FakeOptions toggle(String id, String pl, String english, boolean on) {
        values.put(id, new GameOption(id, GameOption.Kind.TOGGLE, w(pl, english), w(on ? "Wł." : "Wył.", on ? "ON" : "OFF"), on ? 1 : 0, List.of()));
        return this;
    }

    public FakeOptions slider(String id, String pl, String english, double position, DoubleFunction<String> text) {
        texts.put(id, text);
        values.put(id, new GameOption(id, GameOption.Kind.SLIDER, w(pl, english), text.apply(position), position, List.of()));
        return this;
    }

    /** Choices as "polski|English". */
    public FakeOptions choice(String id, String pl, String english, int index, String... choices) {
        List<String> list = new ArrayList<>();
        for (String c : choices) list.add(c.contains("|") ? c.split("\\|")[en ? 1 : 0] : c);
        values.put(id, new GameOption(id, GameOption.Kind.CHOICE, w(pl, english), list.get(index), index, list));
        return this;
    }

    private static String percent(double v) {
        return Math.round(v * 100) + "%";
    }

    /** The options of a recent game version. */
    public FakeOptions sample() {
        choice("graphicsMode", "Grafika", "Graphics", 1, "Szybka|Fast", "Dokładna|Fancy", "Fantastyczna!|Fabulous!");
        slider("renderDistance", "Zasięg renderowania", "Render Distance", 10 / 30.0, v -> Math.round(2 + v * 30) + w(" chunków", " chunks"));
        slider("simulationDistance", "Zasięg symulacji", "Simulation Distance", 7 / 27.0, v -> Math.round(5 + v * 27) + w(" chunków", " chunks"));
        slider("maxFps", "Maks. liczba klatek", "Max Framerate", 0.42, v -> v >= 0.999 ? w("Bez limitu", "Unlimited") : Math.round(10 + v * 250) / 10 * 10 + " FPS");
        toggle("enableVsync", "VSync", "VSync", false);
        toggle("fullscreen", "Pełny ekran", "Fullscreen", false);
        choice("guiScale", "Skala interfejsu", "GUI Scale", 0, "Auto", "1", "2", "3", "4");
        slider("gamma", "Jasność", "Brightness", 0.5, v -> v <= 0.001 ? w("Ciemno", "Moody") : v >= 0.999 ? w("Jasno", "Bright") : percent(v));
        choice("renderClouds", "Chmury", "Clouds", 2, "Wył.|OFF", "Szybkie|Fast", "Dokładne|Fancy");
        choice("particles", "Cząsteczki", "Particles", 0, "Wszystkie|All", "Zmniejszone|Decreased", "Minimalne|Minimal");
        toggle("ao", "Gładkie oświetlenie", "Smooth Lighting", true);
        slider("biomeBlendRadius", "Przenikanie biomów", "Biome Blend", 2 / 7.0, v -> { long r = Math.round(v * 7) * 2 + 1; return r + "x" + r; });
        toggle("entityShadows", "Cienie bytów", "Entity Shadows", true);
        slider("entityDistanceScaling", "Zasięg bytów", "Entity Distance", 0.25, v -> Math.round(50 + v * 450) + "%");
        slider("mipmapLevels", "Poziomy mipmap", "Mipmap Levels", 1, v -> Math.round(v * 4) == 0 ? w("Wył.", "OFF") : Long.toString(Math.round(v * 4)));
        slider("fov", "Pole widzenia", "FOV", 40 / 80.0, v -> Math.round(30 + v * 80) == 70 ? w("Normalne", "Normal") : Long.toString(Math.round(30 + v * 80)));
        slider("fovEffectScale", "Efekty pola widzenia", "FOV Effects", 1, FakeOptions::percent);
        slider("screenEffectScale", "Efekty zniekształceń", "Distortion Effects", 1, FakeOptions::percent);
        toggle("bobView", "Kołysanie widoku", "View Bobbing", true);
        choice("attackIndicator", "Wskaźnik ataku", "Attack Indicator", 1, "Wył.|OFF", "Celownik|Crosshair", "Pasek szybkiego wyboru|Hotbar");
        for (String[] s : new String[][] {{"master", "Głośność główna", "Master Volume"}, {"music", "Muzyka", "Music"}, {"record", "Szafa grająca / bloki dźwiękowe", "Jukebox/Note Blocks"},
                {"weather", "Pogoda", "Weather"}, {"block", "Bloki", "Blocks"}, {"hostile", "Wrogie stworzenia", "Hostile Creatures"}, {"neutral", "Przyjazne stworzenia", "Friendly Creatures"},
                {"player", "Gracze", "Players"}, {"ambient", "Otoczenie", "Ambient/Environment"}, {"voice", "Głos / mowa", "Voice/Speech"}}) {
            slider("soundCategory_" + s[0], s[1], s[2], s[0].equals("music") ? 0.35 : 1, v -> v <= 0.001 ? w("Wył.", "OFF") : percent(v));
        }
        toggle("showSubtitles", "Wyświetlaj napisy", "Show Subtitles", false);
        toggle("directionalAudio", "Dźwięk kierunkowy", "Directional Audio", false);
        slider("mouseSensitivity", "Czułość", "Sensitivity", 0.5, v -> v <= 0.001 ? w("*ziew*", "*yawn*") : v >= 0.999 ? w("HIPERPRĘDKOŚĆ!!!", "HYPERSPEED!!!") : Math.round(v * 200) + "%");
        toggle("invertYMouse", "Odwróć mysz", "Invert Mouse", false);
        slider("mouseWheelSensitivity", "Czułość przewijania", "Scroll Sensitivity", 0.1, v -> String.format(java.util.Locale.ROOT, "%.2f", 0.01 + v * 9.99));
        toggle("rawMouseInput", "Surowe dane myszy", "Raw Input", true);
        toggle("autoJump", "Automatyczny skok", "Auto-Jump", false);
        choice("toggleCrouch", "Skradanie", "Sneak", 0, "Przytrzymanie|Hold", "Przełączanie|Toggle");
        choice("toggleSprint", "Sprint", "Sprint", 0, "Przytrzymanie|Hold", "Przełączanie|Toggle");
        choice("chatVisibility", "Czat", "Chat", 0, "Widoczny|Shown", "Tylko polecenia|Commands Only", "Ukryty|Hidden");
        toggle("chatColors", "Kolory", "Colors", true);
        toggle("chatLinks", "Odnośniki", "Web Links", true);
        slider("chatOpacity", "Przezroczystość tekstu czatu", "Chat Text Opacity", 1, v -> Math.round(10 + v * 90) + "%");
        slider("chatScale", "Rozmiar tekstu czatu", "Chat Text Size", 1, v -> v <= 0.001 ? w("Wył.", "OFF") : percent(v));
        slider("chatWidth", "Szerokość", "Width", 1, v -> Math.round(40 + v * 280) + "px");
        toggle("showAutosaveIndicator", "Wskaźnik autozapisu", "Autosave Indicator", true);
        slider("notificationDisplayTime", "Czas powiadomień", "Notification Time", 1 / 15.0, v -> String.format(java.util.Locale.ROOT, "%.1fx", 0.5 + v * 9.5));
        choice("mainHand", "Ręka główna", "Main Hand", 1, "Lewa|Left", "Prawa|Right");
        choice("narrator", "Narrator", "Narrator", 0, "Wył.|OFF", "Opowiada wszystko|Narrates All", "Opowiada czat|Narrates Chat", "Opowiada system|Narrates System");
        toggle("highContrast", "Wysoki kontrast", "High Contrast", false);
        // an option of the game the Hammer screen has no place for yet – it must still get a row
        toggle("someNewOption", "Nowa opcja gry", "A new game option", true);
        for (String[] s : new String[][] {{"cape", "Peleryna", "Cape"}, {"jacket", "Kurtka", "Jacket"}, {"left_sleeve", "Lewy rękaw", "Left Sleeve"}, {"right_sleeve", "Prawy rękaw", "Right Sleeve"},
                {"left_pants_leg", "Lewa nogawka", "Left Pants Leg"}, {"right_pants_leg", "Prawa nogawka", "Right Pants Leg"}, {"hat", "Nakrycie głowy", "Hat"}}) {
            toggle("modelPart_" + s[0], s[1], s[2], true);
        }
        return this;
    }

    @Override
    public List<GameOption> list() {
        return new ArrayList<>(values.values());
    }

    @Override
    public String preview(String id, double position) {
        return texts.get(id).apply(position);
    }

    @Override
    public void set(String id, double value) {
        calls.add("set:" + id + "=" + (Math.round(value * 1000) / 1000.0));
        GameOption o = values.get(id);
        switch (o.kind()) {
            case TOGGLE -> values.put(id, new GameOption(id, o.kind(), o.label(), w(value > 0.5 ? "Wł." : "Wył.", value > 0.5 ? "ON" : "OFF"), value > 0.5 ? 1 : 0, List.of()));
            case SLIDER -> values.put(id, new GameOption(id, o.kind(), o.label(), texts.get(id).apply(value), value, List.of()));
            case CHOICE -> values.put(id, new GameOption(id, o.kind(), o.label(), o.choices().get((int) value), (int) value, o.choices()));
        }
    }

    @Override
    public void save() {
        calls.add("save");
    }

    @Override
    public void open(GameScreen which, UiScreen back) {
        calls.add("open:" + which);
    }

    @Override
    public boolean has(GameScreen which) {
        return screens.contains(which);
    }
}
