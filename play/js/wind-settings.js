/* wind-settings.js: how the wind behaves. The wind lab (a private tool, kept
   outside this folder) rewrites this file; it is safe to edit by hand too.
   1 is the tuned default unless a unit is given. */
window.CC.WIND = {
  gustOften: 1,      // how many gusts cross the field
  gustSize: 1,       // how broad each one is
  gustSpeed: 1,      // how fast its front sweeps in
  gustLast: 1,       // how long it keeps blowing
  gustLull: 1,       // how long the quiet lasts before it blows again
  gustPush: 1,       // how hard it leans on the crop
  gustEdge: 1,       // how sudden its leading edge is
  gustRough: 1,      // ragged front and streaks inside it
  breeze: 1,         // movement between gusts
  streaks: 1,        // long uneven streaks inside a gust, lying along the wind
  puffPush: 0,       // travelling waves inside a gust; off, they look like water
  puffSize: 1.4,     // how far apart those waves are
  puffSpeed: 4.4,    // m/s
  springBack: 3.6,   // how quickly the crop swings back (radians a second)
  settle: 1.9,       // how quickly it stops swinging
  eddies: 0.6,       // small, disorderly movement
  bend: 1,           // how far stalks lean
  strongPush: 1,     // how much further the strongest gusts push them
  stalkSpring: 1,    // how quick each stalk's own quiver is
  shiver: 1,         // how strong that quiver is
  sheen: 1,          // how much the light changes as the crop bends
  trees: 1           // how much trees and hedges move
};
