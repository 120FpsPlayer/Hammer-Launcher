#!/bin/bash
# Every built mixin of Hammer Client against the mapped game of its version (seconds for all of them). After `./gradlew build`:
#   tools/mixcheck/check.sh [1.21.1 26.4 …]     (no names: every target but the legacy 1.8.9)
# Exit code 1 when a mixin names something that version does not have. CI runs it after the build.
cd "$(dirname "$0")/../.." || exit 2
CACHE="${GRADLE_USER_HOME:-$HOME/.gradle}/caches"
ASM=$(ls "$CACHE"/modules-2/files-2.1/org.ow2.asm/asm/*/*/asm-[0-9]*.jar 2>/dev/null | grep -v sources | sort -V | tail -1)
TREE=$(ls "$CACHE"/modules-2/files-2.1/org.ow2.asm/asm-tree/*/*/asm-tree-[0-9]*.jar 2>/dev/null | grep -v sources | sort -V | tail -1)
GAME="$CACHE/fabric-loom/minecraftMaven/net/minecraft"
JAVA="${JAVA_HOME:+$JAVA_HOME/bin/}java"
export ASM TREE GAME JAVA
one() {
  jar=$(ls "$GAME"/minecraft-merged/"$1"-loom.mappings.*/minecraft-merged-"$1"-*.jar "$GAME"/minecraft-merged-deobf/"$1"/*.jar 2>/dev/null | grep -v sources | head -1)
  dir="versions/$1/build/classes/java/main/pl/hammershop/client/fabric/mixin"
  if [ -z "$ASM" ] || [ -z "$TREE" ] || [ -z "$jar" ] || [ ! -d "$dir" ]; then echo "== $1: nothing to check (not built here)"; return 0; fi
  out=$("$JAVA" -cp "$ASM:$TREE" tools/mixcheck/MixCheck.java "$dir" "$jar" 2>&1 | grep -v "Picked up")
  last=$(tail -1 <<<"$out")
  if [ "$last" = "MixCheck: OK" ]; then echo "== $1: OK"; else printf '== %s: %s\n' "$1" "$out"; return 1; fi
}
export -f one
if [ $# -gt 0 ]; then LIST=("$@"); else mapfile -t LIST < <(ls versions | grep -E '^[0-9]' | grep -v '^1\.8\.9$'); fi
printf '%s\n' "${LIST[@]}" | xargs -P4 -I{} bash -c 'one "$1"' _ {}
[ $? -eq 0 ] || { echo "MixCheck: a mixin does not fit its version (see above)"; exit 1; }
