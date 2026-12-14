package pl.hammershop.client.core;

/**
 * „Tryb AFK”: no key, click or mouse move for a while means you are away – the game then draws fewer frames and the
 * screen dims with "AFK – 12:34". The first input brings everything back at once. Only on your computer: nothing is
 * sent to the server and your character does nothing by itself.
 */
public final class Afk {
    private long lastInput = System.currentTimeMillis();
    private long lastSeen;

    /** A key, a mouse button, the wheel or a mouse move. */
    public void input(long now) {
        lastInput = now;
    }

    public long lastInput() {
        return lastInput;
    }

    /** Away right now: nothing was pressed or moved for `afterMs`. */
    public boolean away(long now, long afterMs) {
        return now - lastInput >= afterMs;
    }

    /** How long the player has been away (since the last input), ms. */
    public long awayFor(long now) {
        return Math.max(0, now - lastInput);
    }

    /** 0 → 1 while the dimming fades in over the first second of being away, back to 0 at once on input. */
    public float fade(long now, long afterMs) {
        long over = now - lastInput - afterMs;
        lastSeen = now;
        return over <= 0 ? 0f : Math.min(1f, over / 1000f);
    }

    public long lastSeen() {
        return lastSeen;
    }
}
