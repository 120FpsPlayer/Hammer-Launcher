package pl.hammershop.client.core;

import java.util.Locale;

/** Number and time formatting (decimal comma for Polish). */
public final class Fmt {
    public static boolean comma = true;

    private Fmt() {
    }

    public static String num(double v, int decimals) {
        if (decimals < 0 || decimals > 6 || !(Math.abs(v) < 1e9)) {
            String s = String.format(Locale.ROOT, "%." + decimals + "f", v);
            return comma ? s.replace('.', ',') : s;
        }
        // (written by hand: the HUD asks for a dozen numbers in every frame, and String.format takes a microsecond for each)
        long pow = 1;
        for (int i = 0; i < decimals; i++) pow *= 10;
        long all = Math.round(Math.abs(v) * pow);
        StringBuilder s = new StringBuilder(16);
        if (Double.compare(v, 0.0) < 0) s.append('-');
        s.append(all / pow);
        if (decimals > 0) {
            s.append(comma ? ',' : '.');
            long rest = all % pow;
            for (long p = pow / 10; p > 0; p /= 10) s.append((char) ('0' + rest / p % 10));
        }
        return s.toString();
    }

    /** 1234567 → „1 234 567” (“1,234,567”). */
    public static String grouped(long n) {
        StringBuilder s = new StringBuilder(Long.toString(Math.abs(n)));
        for (int i = s.length() - 3; i > 0; i -= 3) s.insert(i, comma ? ' ' : ',');
        return n < 0 ? "-" + s : s.toString();
    }

    /** 3725 s → "1:02:05", 125 s → "2:05". */
    public static String clock(long seconds) {
        long h = seconds / 3600;
        long m = (seconds % 3600) / 60;
        long s = seconds % 60;
        if (seconds < 0) return h < 0 ? String.format(Locale.ROOT, "%d:%02d:%02d", h, m, s) : String.format(Locale.ROOT, "%d:%02d", m, s);
        StringBuilder b = new StringBuilder(10);
        if (h > 0) b.append(h).append(m < 10 ? ":0" : ":");
        return b.append(m).append(s < 10 ? ":0" : ":").append(s).toString();
    }

    public static String roman(int n) {
        String[] r = {"", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"};
        return n >= 0 && n < r.length ? r[n] : String.valueOf(n);
    }
}
