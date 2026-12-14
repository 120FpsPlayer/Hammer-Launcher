package pl.hammershop.client.core;

/** „Minutnik”: counts down from a time you set; the key starts it, pauses it and – once it rang – starts it again. */
public final class Countdown {
    private boolean running;
    private long endAt;
    private long left;
    private long rangAt = -1;
    private long length;

    /** The key: start (from `lengthMs`) → pause → go on; after it rang, a press starts it afresh. */
    public void press(long now, long lengthMs) {
        if (running) {
            left = Math.max(0, endAt - now);
            running = false;
        } else {
            if (left <= 0) {
                left = Math.max(1000, lengthMs);
                length = left;
            }
            endAt = now + left;
            running = true;
            rangAt = -1;
        }
    }

    public void reset() {
        running = false;
        left = 0;
        rangAt = -1;
    }

    /** True once, at the moment the time is up. */
    public boolean tick(long now) {
        if (!running || now < endAt) return false;
        running = false;
        left = 0;
        rangAt = now;
        return true;
    }

    public boolean running() {
        return running;
    }

    /** Started and not over yet (running or paused). */
    public boolean set() {
        return running || left > 0;
    }

    public long remaining(long now) {
        return running ? Math.max(0, endAt - now) : left;
    }

    /** How long ago it rang (ms), or -1 when it did not (or was started again). */
    public long sinceRang(long now) {
        return rangAt < 0 ? -1 : now - rangAt;
    }

    /** The share of the set time that is still left, 0–1. */
    public float share(long now) {
        return length <= 0 ? 0f : Math.max(0f, Math.min(1f, remaining(now) / (float) length));
    }
}
