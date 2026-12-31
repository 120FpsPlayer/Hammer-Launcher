package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.api.Platform.Span;

import java.util.List;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PackNoteTest {
    private static Span span(String text) {
        return new Span(text, -1, 0);
    }

    private static String shown(List<Span> message) {
        return PackNote.lines(message).stream().map(l -> l.rule() ? "--" : l.words().stream().map(Span::text).collect(Collectors.joining())).collect(Collectors.joining("|"));
    }

    /** The server's own words stand behind the game's sentence, whatever the language says between them. */
    @Test
    void onlyWhatTheServerSays() {
        List<Span> text = List.of(new Span("Odrzucenie paczki rozłączy.", 0xFFFF55, 1), span("\n\nWiadomość z serwera:\n"), new Span("PRZYKLAD", 0xFFAA00, 1), span("\nzagraj"));
        List<Span> said = PackNote.after(text, "\n\nWiadomość z serwera:\n");
        assertEquals("PRZYKLAD\nzagraj", said.stream().map(Span::text).collect(Collectors.joining()));
        assertEquals(0xFFAA00, said.get(0).rgb());
        assertTrue(PackNote.after(text, "Message from server:").isEmpty());
        assertTrue(PackNote.after(text, "").isEmpty());
        // the mark in the middle of one span
        assertEquals("tak", PackNote.after(List.of(span("Czy pobrać?@@tak")), "@@").get(0).text());
    }

    /** The lines and arrows a server draws for the game's window: a rule between words, nothing at the ends. */
    @Test
    void linesAndArrows() {
        assertEquals("NAZWA|musisz zezwolić.", shown(List.of(span("\n  NAZWA  \nmusisz zezwolić.\n▬▬▬▬▬▬▬▬▬▬\n      ❚\n      ▼"))).replaceAll("\\|--$", ""));
        assertEquals("A|--|B", shown(List.of(span("══════\nA\n\n══════\nB"))));
        assertEquals("A|--|B", shown(List.of(span("A\n"), new Span("                 ", 0xFF0000, Span.STRIKE), span("\nB"))));
        assertEquals("A||B", shown(List.of(span("A\n\n\n \nB\n\n"))));
        assertEquals("", shown(List.of(span("\n \n"))));
        // colour codes inside the text are read as well
        assertEquals("Cześć", shown(List.of(span("§6§lCześć"))));
    }

    /** Words, numbers and pictures of a server's own font are never taken for a drawing. */
    @Test
    void wordsStay() {
        assertFalse(PackNote.art("v2.0"));
        assertFalse(PackNote.art("ツ"));
        assertFalse(PackNote.art("\uE001"));
        assertTrue(PackNote.art("--->"));
        assertTrue(PackNote.art("⬇"));
    }
}
