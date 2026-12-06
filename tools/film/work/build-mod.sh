#!/bin/bash
# Builds Hammer Client for one Minecraft version (copy of the repo's hammer-client in work/src). Maven Central throttles: retry.
F="$(cd "$(dirname "$0")/.." && pwd)"
cd "$F/work/src/hammer-client" || exit 1
export JAVA_HOME=/usr/lib/jvm/java-25-openjdk-amd64
export HAMMER_TARGETS="${1:-1.21.1}"
for attempt in 1 2 3 4 5 6 7 8; do
  ./gradlew dist --no-daemon > "$F/work/gradle-build.log" 2>&1 && { echo "EXIT 0" >> "$F/work/gradle-build.log"; exit 0; }
  echo "attempt $attempt failed" >> "$F/work/gradle-attempts.log"
  sleep 40
done
echo "EXIT 1" >> "$F/work/gradle-build.log"
