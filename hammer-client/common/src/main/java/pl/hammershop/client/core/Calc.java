package pl.hammershop.client.core;

import java.util.Locale;

/**
 * „Kalkulator w czacie”: "=64*9+3" typed into the chat is worked out here and never sent. Numbers with a decimal dot
 * or comma, + − * / ^ and brackets, "x" and ":" as times and divided by, "s" after a number for stacks (3s = 192),
 * "k" for thousands, sqrt( ) and pi. A whole result of a stack or more is also shown in stacks and shulker boxes.
 */
public final class Calc {
    /** What an input gave: the number, or `error` (a lang key such as "calc.zero") when it cannot be worked out. */
    public record Result(double value, String error) {
        public boolean ok() {
            return error == null;
        }
    }

    public static final int STACK = 64;
    /** A shulker box or a single chest: 27 stacks. */
    public static final int BOX = 27 * STACK;
    static final int MAX_LENGTH = 96;

    private final String s;
    private int at;
    private int depth;

    private Calc(String s) {
        this.s = s;
    }

    /**
     * Works out an expression (without the leading "="). Null when the text is no expression at all – then it is an
     * ordinary chat message (":)" after an "=" and the like).
     */
    public static Result eval(String text) {
        if (text == null) return null;
        String t = text.trim().toLowerCase(Locale.ROOT).replace('×', '*').replace('·', '*').replace('÷', '/').replace('−', '-').replace('–', '-');
        if (t.isEmpty() || t.length() > MAX_LENGTH) return null;
        boolean digit = false;
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            if (c >= '0' && c <= '9') digit = true;
            else if ("+-*/^().,:x% \tskpiqrt".indexOf(c) < 0) return null;
        }
        if (!digit && !t.contains("pi")) return null;
        Calc c = new Calc(t);
        try {
            double v = c.sum();
            c.space();
            if (c.at < t.length()) return null;
            if (Double.isNaN(v) || Double.isInfinite(v)) return new Result(0, "calc.zero");
            if (Math.abs(v) > 1e15) return new Result(0, "calc.big");
            return new Result(v, null);
        } catch (ArithmeticException e) {
            return new Result(0, "calc.zero");
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private void space() {
        while (at < s.length() && (s.charAt(at) == ' ' || s.charAt(at) == '\t')) at++;
    }

    private boolean take(char c) {
        space();
        if (at < s.length() && s.charAt(at) == c) {
            at++;
            return true;
        }
        return false;
    }

    private double sum() {
        double v = product();
        while (true) {
            if (take('+')) v += product();
            else if (take('-')) v -= product();
            else return v;
        }
    }

    private double product() {
        double v = power();
        while (true) {
            if (take('*') || take('x')) v *= power();
            else if (take('/') || take(':')) {
                double d = power();
                if (d == 0) throw new ArithmeticException();
                v /= d;
            } else if (take('%')) {
                double d = power();
                if (d == 0) throw new ArithmeticException();
                v %= d;
            } else return v;
        }
    }

    private double power() {
        double v = unary();
        if (take('^')) return Math.pow(v, power());
        return v;
    }

    private double unary() {
        if (take('-')) return -unary();
        if (take('+')) return unary();
        return suffix(primary());
    }

    /** "3s" = three stacks, "2k" = two thousand. */
    private double suffix(double v) {
        if (at < s.length() && s.charAt(at) == 's' && !s.startsWith("sqrt", at)) {
            at++;
            return v * STACK;
        }
        if (at < s.length() && s.charAt(at) == 'k') {
            at++;
            return v * 1000;
        }
        return v;
    }

    private double primary() {
        space();
        if (++depth > 32) throw new IllegalArgumentException();
        try {
            if (take('(')) {
                double v = sum();
                if (!take(')')) throw new IllegalArgumentException();
                return v;
            }
            if (s.startsWith("sqrt", at)) {
                at += 4;
                if (!take('(')) throw new IllegalArgumentException();
                double v = sum();
                if (!take(')')) throw new IllegalArgumentException();
                if (v < 0) throw new ArithmeticException();
                return Math.sqrt(v);
            }
            if (s.startsWith("pi", at)) {
                at += 2;
                return Math.PI;
            }
            int from = at;
            boolean dot = false;
            while (at < s.length()) {
                char c = s.charAt(at);
                if (c >= '0' && c <= '9') at++;
                else if ((c == '.' || c == ',') && !dot && at + 1 < s.length() && Character.isDigit(s.charAt(at + 1))) {
                    dot = true;
                    at++;
                } else break;
            }
            if (at == from) throw new IllegalArgumentException();
            return Double.parseDouble(s.substring(from, at).replace(',', '.'));
        } finally {
            depth--;
        }
    }

    /** 579 → "579", 2.5 → "2,5", 1/3 → "0,3333" (the decimal comma for Polish players). */
    public static String number(double v) {
        if (Math.abs(v - Math.rint(v)) < 1e-9 && Math.abs(v) < 1e15) return String.valueOf((long) Math.rint(v));
        String s = String.format(Locale.ROOT, "%.4f", v);
        s = s.replaceAll("0+$", "");
        if (s.endsWith(".")) s = s.substring(0, s.length() - 1);
        return Fmt.comma ? s.replace('.', ',') : s;
    }

    /** {shulker boxes, stacks, single items} of a count – 3700 → {2, 3, 52}. */
    public static long[] split(long items) {
        long n = Math.max(0, items);
        return new long[] {n / BOX, n % BOX / STACK, n % STACK};
    }

    /** "9 stacków + 3", "1 skrzynia + 2 staki", or "" below one stack and for anything that is not a whole count. */
    public static String stacks(double value) {
        if (value < STACK || Math.abs(value - Math.rint(value)) > 1e-9 || value > 1e12) return "";
        long[] p = split((long) Math.rint(value));
        StringBuilder b = new StringBuilder();
        if (p[0] > 0) b.append(p[0]).append(' ').append(plural(p[0], "calc.box"));
        if (p[1] > 0) b.append(b.length() > 0 ? " + " : "").append(p[1]).append(' ').append(plural(p[1], "calc.stack"));
        if (p[2] > 0) b.append(" + ").append(p[2]);
        return b.toString();
    }

    /** Only stacks, for the HUD: 130 → "2 × 64 + 2", 128 → "2 × 64", below a stack "". */
    public static String shortStacks(long items) {
        if (items < STACK) return "";
        long rest = items % STACK;
        return items / STACK + " × " + STACK + (rest > 0 ? " + " + rest : "");
    }

    /** Polish needs three forms (1 stack, 2 staki, 5 stacków); the keys are "&lt;key&gt;.one", ".few" and ".many". */
    public static String plural(long n, String key) {
        long a = Math.abs(n);
        String form = a == 1 ? "one" : a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14) ? "few" : "many";
        return Lang.t(key + "." + form);
    }

    /**
     * The line the player sees for "=…": "64*9+3 = 579 (9 stacków + 3)", or the reason it cannot be worked out. Null
     * when the text is no expression – it goes to the chat as usual.
     */
    public static String answer(String text) {
        Result r = eval(text);
        if (r == null) return null;
        String shown = text.trim();
        if (!r.ok()) return Lang.t(r.error(), shown);
        String stacks = stacks(r.value());
        return shown + " = " + number(r.value()) + (stacks.isEmpty() ? "" : "  (" + stacks + ")");
    }
}
