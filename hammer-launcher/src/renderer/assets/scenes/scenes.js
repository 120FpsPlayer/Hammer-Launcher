'use strict';
/* The rendered 3D pictures behind the pages of the launcher (made by tools/scenes, 1920×1080): which there are, where
   the player's own figure stands in one (the point between its feet and its height as shares of the picture, yaw in
   degrees) and the colour of its light. A page whose picture is not listed here shows „graj” (js/scene.js).
   `isles`: the floating islands of Instancje (isles/<id>.webp, 1000×1000 with alpha). */
window.HS_SCENES = {
  graj: { figure: { x: 0.262, y: 0.832, h: 0.36, yaw: -18 }, light: '#ffb066' },
  instancje: { light: '#ffb27a' },
  szafa: { figure: { x: 0.262, y: 0.682, h: 0.38, yaw: -12 }, light: '#ffb066' },
  sklep: { figure: { x: 0.5, y: 0.612, h: 0.24, yaw: 0 }, light: '#ffc27a' },
  przekuwanie: { light: '#ffb066' },
  isles: [],
};
