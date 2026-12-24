package pl.hammershop.client.preview;

import pl.hammershop.client.api.Platform.PauseBook;

import java.util.ArrayList;
import java.util.List;

/** A pretend pause menu: the buttons of the newest game on a server, or whatever a test puts there. */
final class FakePause implements PauseBook {
    List<Entry> entries = server();
    final List<String> pressed = new ArrayList<>();
    /** The name the player gave the world. */
    String world = "";
    int opened;
    int classics;

    static List<Entry> of(Object... kindLabel) {
        List<Entry> out = new ArrayList<>();
        for (int i = 0; i < kindLabel.length; i += 3) out.add(new Entry((Kind) kindLabel[i], (String) kindLabel[i + 1], (Boolean) kindLabel[i + 2], i / 3));
        return out;
    }

    static List<Entry> server() {
        return of(Kind.RESUME, "Powrót do gry", true, Kind.ADVANCEMENTS, "Postępy", true, Kind.STATS, "Statystyki", true, Kind.FRIENDS, "Znajomi", true, Kind.PLAYERS, "Inni gracze", true,
                Kind.BUGS, "Zgłoś błędy", true, Kind.FEEDBACK, "Prześlij opinię", true, Kind.OTHER, "Linki serwera...", true, Kind.OPTIONS, "Ustawienia...", true, Kind.WORLD, "Opcje świata...", true, Kind.QUIT, "Rozłącz", true);
    }

    static List<Entry> world() {
        return of(Kind.RESUME, "Powrót do gry", true, Kind.ADVANCEMENTS, "Postępy", true, Kind.STATS, "Statystyki", true, Kind.FEEDBACK, "Prześlij opinię", true, Kind.BUGS, "Zgłoś błędy", true,
                Kind.OPTIONS, "Ustawienia...", true, Kind.LAN, "Otwórz dla sieci LAN", true, Kind.QUIT, "Zapisz i wyjdź do ekranu tytułowego", true);
    }

    @Override
    public void open() {
        opened++;
    }

    @Override
    public List<Entry> entries() {
        return entries;
    }

    @Override
    public void press(Entry entry) {
        pressed.add(entry.kind() + ":" + entry.label());
    }

    @Override
    public void classic() {
        classics++;
    }

    @Override
    public String worldName() {
        return world;
    }
}
