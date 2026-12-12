#!/bin/bash
# Stops film 10's game and display only (patterns name this folder / display :91 – never another film's processes).
F="$(cd "$(dirname "$0")" && pwd)"
pkill -9 -f "$F/work/mc/instances/film" 2>/dev/null
pkill -f "node run10.js" 2>/dev/null
sleep 1
pkill -f "Xvfb :91" 2>/dev/null
pkill -f "x11grab.*:91" 2>/dev/null
echo stopped
