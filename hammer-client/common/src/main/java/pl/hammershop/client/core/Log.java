package pl.hammershop.client.core;

public final class Log {
    /**
     * Where the lines go. SLF4J where it writes somewhere (1.17 on); games before 1.17 log with Log4j only – there
     * SLF4J (its API comes with Fabric Loader) has nothing to write to and would swallow every line, and before 1.14
     * (Legacy Fabric) SLF4J is not there at all. SLF4J is touched only inside {@link Slf}, so a game without it never
     * loads a class of it.
     */
    private static final int SLF = 1, LOG4J = 2, NONE = 0;
    private static final int TO = pick();
    private static final Object OLD = TO == LOG4J ? log4j() : null;

    private Log() {
    }

    private static int pick() {
        try {
            if (Slf.works()) return SLF;
        } catch (Throwable t) {
            // no SLF4J in this game
        }
        try {
            Class.forName("org.apache.logging.log4j.LogManager");
            return LOG4J;
        } catch (Throwable t) {
            return NONE;
        }
    }

    private static Object log4j() {
        try {
            return org.apache.logging.log4j.LogManager.getLogger("Hammer Client");
        } catch (Throwable t) {
            return null;
        }
    }

    public static void info(String message) {
        if (TO == SLF) Slf.info(message);
        else if (OLD != null) ((org.apache.logging.log4j.Logger) OLD).info("[Hammer Client] " + message);
        else System.out.println("[Hammer Client] " + message);
    }

    public static void warn(String message, Throwable t) {
        if (TO == SLF) Slf.warn(message, t);
        else if (OLD != null) ((org.apache.logging.log4j.Logger) OLD).warn("[Hammer Client] " + message, t);
        else {
            System.err.println("[Hammer Client] " + message);
            if (t != null) t.printStackTrace();
        }
    }

    /** Everything that names SLF4J. */
    private static final class Slf {
        private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger("Hammer Client");

        static boolean works() {
            return !(org.slf4j.LoggerFactory.getILoggerFactory() instanceof org.slf4j.helpers.NOPLoggerFactory);
        }

        static void info(String message) {
            LOG.info("[Hammer Client] {}", message);
        }

        static void warn(String message, Throwable t) {
            LOG.warn("[Hammer Client] " + message, t);
        }
    }
}
