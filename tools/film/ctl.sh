#!/bin/bash
# Sends one snippet to a running ctl14.py session and waits for it:  ./ctl.sh <name> <<'PY' … PY     (./ctl.sh stop ends the session)
F="$(cd "$(dirname "$0")" && pwd)"; C=$F/work/ctl
if [ "$1" = stop ]; then touch $C/stop; exit 0; fi
N="$(date +%s%N)-$1"
cat > $C/$N.tmp; mv $C/$N.tmp $C/$N.py
for i in $(seq 1 ${WAIT:-600}); do [ -f $C/$N.py.done ] && break; sleep 0.5; done
cat $C/$N.py.done 2>/dev/null || echo "still running"
