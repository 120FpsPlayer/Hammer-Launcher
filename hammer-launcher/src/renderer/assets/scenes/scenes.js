'use strict';
/* Made by tools/scenes – the rendered 3D pictures behind the pages (1920×1080, js/scene.js): the colour of each one's
   light, and where figures stand in it (feet and height as shares of the picture, yaw in radians) – 'main' is the
   player's own. A picture that is not listed here is not there yet: its page shows 'graj'. The floating islands of
   Instancje are isles/<id>.webp (900×900 with alpha). */
window.HS_SCENES = {
  "fps": {"figures":{},"light":"#ffb066"},
  "galeria": {"figures":{},"light":"#ffb878"},
  "graj": {"light":"#ffb066","figures":{"main":{"x":0.262,"y":0.832,"h":0.36,"yaw":0.31}}},
  "instancje": {"light":"#ffb27a","figures":{}},
  "konsola": {"figures":{},"light":"#7fe8d0"},
  "mody": {"figures":{},"light":"#ffb878"},
  "moj-serwer": {"figures":{},"light":"#ffb878"},
  "przekuwanie": {"light":"#ffb066","figures":{"a":{"x":0.17,"y":0.69,"h":0.24,"yaw":0.2},"b":{"x":0.86,"y":0.69,"h":0.24,"yaw":-0.2}}},
  "serwery": {"figures":{},"light":"#ffb066"},
  "sezon-1": {"figures":{"main":{"h":0.1618,"x":0.5,"y":0.3697,"yaw":0}},"light":"#ffb878"},
  "sezon-2": {"figures":{"main":{"h":0.1618,"x":0.5,"y":0.3697,"yaw":0}},"light":"#cfe8ff"},
  "sezon-3": {"figures":{"main":{"h":0.1618,"x":0.5,"y":0.3697,"yaw":0}},"light":"#8fe8e0"},
  "sklep": {"light":"#ffc27a","figures":{"main":{"x":0.5,"y":0.612,"h":0.24,"yaw":0},"a":{"x":0.155,"y":0.672,"h":0.2,"yaw":0.3},"b":{"x":0.845,"y":0.672,"h":0.2,"yaw":-0.3}}},
  "swiaty": {"figures":{},"light":"#ffb878"},
  "szafa": {"light":"#ffb066","figures":{"main":{"x":0.262,"y":0.682,"h":0.38,"yaw":0.2}}},
  "ustawienia": {"figures":{},"light":"#ffb878"},
  "znajomi": {"figures":{"a":{"h":0.1622,"x":0.2849,"y":0.7124,"yaw":0.663},"b":{"h":0.1296,"x":0.4112,"y":0.6296,"yaw":0.279},"c":{"h":0.1296,"x":0.6162,"y":0.6296,"yaw":-0.279},"d":{"h":0.1622,"x":0.7409,"y":0.7124,"yaw":-0.663}},"light":"#ff9f50"},
};
