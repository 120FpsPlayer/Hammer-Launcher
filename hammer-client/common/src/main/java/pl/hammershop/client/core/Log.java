package pl.hammershop.client.core;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class Log {
    private static final Logger LOG = LoggerFactory.getLogger("Hammer Client");
    /**
     * Games before 1.17 log with Log4j only: SLF4J (its API comes with Fabric Loader) has nothing to write to there and
     * would swallow every line, so those lines go to Log4j instead. null when SLF4J works.
     */
    private static final Object OLD = old();

    private Log() {
    }

    private static Object old() {
        try {
            if (!(LoggerFactory.getILoggerFactory() instanceof org.slf4j.helpers.NOPLoggerFactory)) return null;
            return org.apache.logging.log4j.LogManager.getLogger("Hammer Client");
        } catch (Throwable t) {
            return null;
        }
    }

    public static void info(String message) {
        if (OLD != null) ((org.apache.logging.log4j.Logger) OLD).info("[Hammer Client] " + message);
        else LOG.info("[Hammer Client] {}", message);
    }

    public static void warn(String message, Throwable t) {
        if (OLD != null) ((org.apache.logging.log4j.Logger) OLD).warn("[Hammer Client] " + message, t);
        else LOG.warn("[Hammer Client] " + message, t);
    }
}
