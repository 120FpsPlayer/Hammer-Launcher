package pl.hammershop.client.preview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.util.List;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.screens.DialogScreen;
import pl.hammershop.client.screens.DialogScreen.Choice;
import pl.hammershop.client.screens.DialogScreen.Kind;
import pl.hammershop.client.screens.GameWidgets;

/** The game's messages, questions and widgets in the Hammer look: pictures (build/preview/U-*.png), and where the game's buttons go. */
class DialogScreenTest {
    private static FakePlatform platform;
    private static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-dialog"));
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.missing.clear();
        platform.inWorld = false;
        Hammer.config().animations = true;
        Hammer.config().gameScreens = true;
        Lang.load("pl_pl");
    }

    private static Span span(String text) {
        return new Span(text, -1, 0);
    }

    /** Drawn a few times: its entrance is over in the last picture. */
    private static void draw(String name, DialogScreen.State s, int w, int h) throws Exception {
        for (int i = 0; i < 6; i++) {
            assertTrue(Hammer.renderDialog(new Java2DGfx(w, h, 2), s, 0, 0));
            Thread.sleep(170);
        }
        Java2DGfx g = new Java2DGfx(w, h, 2);
        assertTrue(Hammer.renderDialog(g, s, 0, 0));
        g.save(new File(out, name + ".png"));
        // the game's widgets go where ours are drawn: in the window, none over another
        for (Choice a : s.choices) {
            assertTrue(a.x >= 0 && a.y >= 0 && a.x + a.w <= g.width() && a.y + a.h <= g.height(), a.label + " is in the window: " + a.x + "," + a.y + " " + a.w + "×" + a.h);
            for (Choice b : s.choices) if (a != b) assertFalse(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, a.label + " over " + b.label);
        }
    }

    @Test
    void pictures() throws Exception {
        DialogScreen.State s = new DialogScreen.State();
        s.clear(Kind.LOST).place = "mc.przyklad.pl";
        s.title = List.of(span("Utracono połączenie"));
        s.text = List.of(new Span("Nie udało się połączyć z serwerem lobby: Outdated client! Please use 26.2", 0xFF5555, 0));
        s.add("Wróć do listy serwerów", true, false, null);
        s.add("Połącz ponownie", true, false, null);
        draw("U-lost", s, 1366, 768);
        draw("U-lost-small", s, 854, 480);

        s.clear(Kind.LOST);
        s.title = List.of(span("Utracono połączenie"));
        s.text = List.of(new Span("Zostałeś zbanowany!\n\n", 0xFF5555, Span.BOLD), new Span("Powód: ", 0xAAAAAA, 0), new Span("niedozwolone modyfikacje\n", 0xFFFFFF, 0), new Span("Odwołanie: ", 0xAAAAAA, 0), new Span("discord.gg/przyklad\n", 0x55FFFF, 0), new Span("ID: #1A2B3C", 0x555555, 0));
        s.add("Wróć do listy serwerów", true, false, null);
        draw("U-ban", s, 1366, 768);

        s.clear(Kind.ASK);
        s.title = List.of(span("Czy na pewno chcesz usunąć ten świat?"));
        s.text = List.of(span("Świat „Moja wyspa” zostanie bezpowrotnie utracony! (Bardzo długo!)"));
        s.add("Usuń", true, false, null);
        s.add("Anuluj", true, true, null);
        draw("U-ask", s, 1366, 768);

        s.clear(Kind.ASK);
        s.title = List.of(span("Czy zrobić kopię zapasową świata?"));
        s.text = List.of(span("Ten świat był ostatnio otwarty w starszej wersji gry. Zanim go otworzysz, zrób kopię – inaczej w razie kłopotów nie będzie do czego wrócić."));
        s.add("Zrób kopię i otwórz", true, false, null);
        s.add("Wiem, co robię!", true, false, null);
        s.add("Anuluj", true, false, null);
        s.add("Usuń dane z pamięci podręcznej", true, false, true);
        draw("U-backup", s, 1366, 768);

        // a server and its resource pack: demanded, with words of its own full of drawn lines; asked for; in a small window
        s.clear(Kind.PACK).place = "mc.przyklad.pl";
        s.required = true;
        s.title = List.of(span("Ten serwer wymaga użycia niestandardowej paczki zasobów."));
        s.text = List.of(new Span("PRZYKLAD.PL\n", 0xFFAA00, Span.BOLD), new Span("Aby zagrać na naszym serwerze\nmusisz zezwolić na instalację\nPaczki zasobów.\n", 0xAAAAAA, 0),
            new Span("▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬\n            ❚\n            ▼", 0x55FFFF, 0));
        s.add("Kontynuuj", true, false, null);
        s.add("Rozłącz", true, false, null);
        draw("U-pack", s, 1366, 768);
        draw("U-pack-small", s, 854, 480);
        s.required = false;
        s.text = List.of();
        draw("U-pack-free", s, 1366, 768);

        platform.inWorld = true;
        s.clear(Kind.LINK);
        s.title = List.of(span("Czy na pewno chcesz otworzyć ten odnośnik?"));
        s.text = List.of(span("https://hammerclient.com/pomoc"));
        s.add("Tak", true, false, null);
        s.add("Skopiuj do schowka", true, false, null);
        s.add("Nie", true, false, null);
        draw("U-link", s, 1366, 768);

        s.clear(Kind.WAIT);
        s.title = List.of(span("Czekam na serwer…"));
        draw("U-wait", s, 1366, 768);

        s.clear(Kind.DEATH);
        s.title = List.of(span("Nie żyjesz!"));
        s.text = List.of(span("Gracz spadł z wysokości"));
        s.score = List.of(span("Wynik: "), new Span("128", 0xFFFF55, 0));
        s.add("Odródź się", true, false, null);
        s.add("Menu główne", false, false, null);
        draw("U-death", s, 1366, 768);
        draw("U-death-small", s, 854, 480);
    }

    @Test
    void widgets() throws Exception {
        for (String style : new String[] {"dark", "classic"}) {
            Hammer.config().glass = style;
            Java2DGfx g = new Java2DGfx(1366, 768, 2);
            GameWidgets.backdrop(g, 0, 0);
            float y = 40;
            for (int i = 0; i < 3; i++) {
                boolean hot = i == 1, on = i != 2;
                Object key = "b" + i;
                for (int n = 0; n < 2; n++) GameWidgets.button(g, key, 60, y, 200, 20, on, hot, 1f);
                assertTrue(GameWidgets.label(g, "Stwórz nowy świat", 60, y, 200, 20, on, -1, 1f));
                GameWidgets.slider(g, "s" + i, 280, y, 150, 20, 0.2f + 0.3f * i, on, hot, 1f);
                assertTrue(GameWidgets.label(g, "Pole widzenia: 90", 280, y, 150, 20, on, -1, 1f));
                assertTrue(GameWidgets.tick(g, "t" + i, "Zezwól na kody", 450, y + 1, 150, 17, i != 1, on, hot, 1f));
                GameWidgets.tab(g, "tab" + i, 60 + i * 100, 200, 100, 24, i == 0, hot, 1f);
                assertTrue(GameWidgets.label(g, new String[] {"Gra", "Świat", "Więcej"}[i], 60 + i * 100, 200, 100, 24, true, -1, 1f));
                y += 30;
            }
            GameWidgets.field(g, "f", 60, 150, 200, 20, true, true);
            assertFalse(GameWidgets.label(g, "日本語", 60, 40, 200, 20, true, -1, 1f), "letters we do not have are the game's to write");
            assertFalse(GameWidgets.label(g, "Bardzo długi napis, który na pewno nie zmieści się na takim małym guziku", 60, 40, 100, 20, true, -1, 1f));
            g.save(new File(out, "U-widgets-" + style + ".png"));
        }
        Hammer.config().glass = "dark";
    }

    @Test
    void theVersionAServerAsksFor() {
        assertEquals("26.2", DialogScreen.wantedVersion("Nie udało się połączyć z serwerem lobby: Outdated client! Please use 26.2", "26.4.1"));
        assertEquals("1.21.4", DialogScreen.wantedVersion("Nieaktualny klient! Użyj wersji 1.21.4", "1.21.11"));
        assertEquals("1.8.9", DialogScreen.wantedVersion("Outdated server! I'm still on 1.8.9", "1.21.11"));
        assertNull(DialogScreen.wantedVersion("Outdated client! Please use 1.21.11", "1.21.11"), "the one that runs is no advice");
        assertNull(DialogScreen.wantedVersion("Zostałeś wyrzucony z 192.168.1.26.2", "1.21.11"));
        assertNull(DialogScreen.wantedVersion("Internal Exception: java.io.IOException", "1.21.11"));
        assertNull(DialogScreen.wantedVersion(null, "1.21.11"));
    }

    @Test
    void switchedOffOrNotThere() {
        DialogScreen.State s = new DialogScreen.State().clear(Kind.INFO);
        Hammer.config().gameScreens = false;
        assertFalse(Hammer.renderDialog(new Java2DGfx(800, 600, 2), s, 0, 0));
        Hammer.config().gameScreens = true;
        platform.missing.add(Platform.Feature.GAME_SCREENS);
        assertFalse(Hammer.gameScreens());
    }
}
