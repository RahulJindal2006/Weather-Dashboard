// The sky, drawn by the graphics card. One fragment shader paints, from the horizon up:
//   the air (darker overhead, lighter at the horizon), the sun's light where the sun really is,
//   stars when it is night and clear, cloud in the amount the weather reports, lit from the sun's
//   side and drifting with the wind, and rain or snow when it is falling.
// Light is added in linear light and encoded at the end. The side of the picture the words sit on is
// held dark enough for white text (the caps near the end); bright cloud there becomes lighter sky
// rather than grey. A fine static grain stops the smooth tones from banding.

export const VERTEX = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

export const FRAGMENT = `
precision highp float;

uniform vec2 u_res;        // size of the picture in pixels
uniform float u_scale;     // picture pixels to one CSS pixel
uniform float u_time;      // seconds; stops while the sky is paused
uniform vec2 u_drift;      // how far the wind has carried the cloud field
uniform vec3 u_top;        // colour overhead
uniform vec3 u_low;        // colour at the horizon
uniform vec3 u_hazeCol;    // the wide light around the sun
uniform vec3 u_glowCol;    // the light close to the sun
uniform float u_glow;      // strength of both
uniform float u_core;      // 1 while the sun itself is in the picture
uniform float u_warm;      // 1 with the sun on the horizon, 0 with it high
uniform vec2 u_sun;        // where the sun is, in pixels from the top left
uniform float u_cover;     // cloud cover, 0 to 1
uniform vec3 u_cloudLit;   // cloud on its sunny side
uniform vec3 u_cloudShade; // and on the other
uniform vec2 u_wind;       // drift of the cloud field each second
uniform float u_rain;      // 0 to 1
uniform float u_snow;      // 0 to 1
uniform float u_fog;       // 0 to 1
uniform float u_stars;     // 0 to 1
uniform float u_calm;      // how far across the words reach, 0 to 1
uniform float u_calmTop;   // and how far down from the top a row of words runs right across, in CSS pixels
uniform float u_capL;      // most luminance allowed behind the words
uniform float u_capR;      // and at the far side
uniform float u_lift;      // how far the sun may lift that limit around itself
uniform float u_seed;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

// Layered noise: four layers for the shapes of things, three where only their broad lie matters.
float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * noise(p);
    p = p * 2.03 + vec2(13.1, 7.7);
    amp *= 0.5;
  }
  return sum / 0.9375;
}

float fbm3(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += amp * noise(p);
    p = p * 2.03 + vec2(13.1, 7.7);
    amp *= 0.5;
  }
  return sum / 0.875;
}

vec3 lin(vec3 c) {
  return pow(max(c, 0.0), vec3(2.2));
}

float lum(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

// A colour brought under a limit by letting the sky behind it through, so that bright cloud becomes
// paler sky rather than grey.
vec3 under(vec3 c, vec3 air, float airLum, float limit) {
  float most = max(limit, airLum);
  float own = lum(c);
  return own > most ? mix(air, c, (most - airLum) / max(own - airLum, 0.0001)) : c;
}

// A scatter of stars: at most one in each cell, most cells empty.
float starSheet(vec2 css, float cell, float small, float large, float seed) {
  vec2 g = css / cell;
  vec2 id = floor(g) + seed;
  vec2 f = fract(g) - 0.5;
  vec2 offset = vec2(hash(id + 2.3), hash(id + 7.9)) - 0.5;
  float size = mix(small, large, hash(id + 4.1)) / cell;
  return smoothstep(size, 0.0, length(f - offset * 0.8)) * pow(hash(id + 11.7), 6.0);
}

// Where a point of the picture falls in the cloud field. The field is laid out in perspective, so
// cloud gathers small and dense toward the horizon, as it does to the eye.
vec2 cloudAt(vec2 uv, float aspect) {
  float e = (1.0 - uv.y) * 0.94 + 0.09;
  return vec2((uv.x - 0.5) * aspect / e, 1.0 / e) * 0.62 + u_drift + u_seed;
}

float cloudField(vec2 p) {
  return fbm(p) + (fbm3(p * 4.1 + 31.0) - 0.5) * 0.26;
}

// One sheet of falling rain: thin slanted strokes in columns, each column at its own pace.
float rainSheet(vec2 px, float scale, float speed, float slant, float seed, float t) {
  vec2 q = px / scale;
  q.x += q.y * slant;
  float column = floor(q.x);
  float rnd = hash(vec2(column, seed));
  float f = fract(q.y * 0.05 - t * speed * (0.7 + rnd * 0.6) + rnd * 17.0);
  float stroke = smoothstep(0.0, 0.3, f) * smoothstep(0.62, 0.3, f);
  float line = smoothstep(0.09, 0.0, abs(fract(q.x) - 0.5));
  return stroke * line * step(0.45, rnd);
}

// One sheet of snow: a soft dot in some cells, sinking and swaying.
float snowSheet(vec2 px, float size, float speed, float seed, float t) {
  vec2 q = px / size;
  q.y -= t * speed;
  q.x += sin(q.y * 0.9 + seed * 3.0) * 0.3 + u_drift.x * 8.0;
  vec2 cell = floor(q);
  vec2 f = fract(q) - 0.5;
  vec2 offset = vec2(hash(cell + seed), hash(cell + seed + 9.1)) - 0.5;
  float d = length(f - offset * 0.6);
  float r = 0.06 + 0.05 * hash(cell + seed + 3.3);
  return smoothstep(r, r * 0.3, d) * step(0.42, hash(cell + seed + 5.7));
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);
  vec2 uv = px / u_res;
  vec2 css = px / u_scale; // rain, snow and stars are sized in CSS pixels, so they look the same on every screen
  float h = 1.0 - uv.y; // 0 at the horizon, 1 at the top
  float aspect = u_res.x / u_res.y;
  float fall = mod(u_time, 600.0);

  // How far this point is from the words: 0 behind them, rising evenly to 1 at the far edge, and 0
  // again along the top, where a row of words runs right across.
  float open = clamp((uv.x - u_calm) / max(1.0 - u_calm, 0.001), 0.0, 1.0);
  open = open * open * (3.0 - 2.0 * open);
  open *= smoothstep(u_calmTop, u_calmTop + 90.0, px.y / u_scale); // the row of saved places along the top

  // The most light a point may carry: low behind the words, more at the far side, and more again
  // close to the sun. Cloud and mist take a limit that itself varies slowly across the sky, so a
  // full cover is a mottled sheet and not one flat tone.
  vec2 toSun = (px - u_sun) / u_res.y;
  float r = length(toSun * vec2(1.0, 1.2));
  float cap = mix(u_capL, u_capR, open);
  cap = max(cap, u_lift * exp(-r * 6.5) * min(1.0, u_glow * 1.8));
  vec2 p = cloudAt(uv, aspect);
  float sheet = fbm3(p * 0.4 + 51.0);
  float capCloud = cap * (0.72 + 0.28 * smoothstep(0.28, 0.72, sheet));

  // the air
  vec3 col = lin(mix(u_low, u_top, pow(h, 0.72)));

  // The sun's light, in three reaches. Far out the sky only pales; closer in it takes the sun's own
  // colour; at the sun it burns out. Paling first is what lets blue meet gold without turning purple.
  vec3 pale = lin(u_hazeCol);
  vec3 near = lin(u_glowCol);
  float reach = min(1.0, u_glow * 2.0);
  float band = u_warm * exp(-h * 8.0) * exp(-toSun.x * toSun.x * 2.2); // along the horizon, when the sun is low
  col = mix(col, pale, clamp(u_glow * 0.55 * exp(-r * 2.4) + reach * band * 0.5, 0.0, 0.9));

  // mist: the lower sky lifts toward the horizon's colour in slow drifting bands
  if (u_fog > 0.001) {
    float mist = fbm3(vec2(uv.x * aspect * 1.3 + u_time * 0.012 + u_seed, h * 4.5));
    vec3 pale = under(lin(u_low) * 1.25, col, lum(col), capCloud);
    col = mix(col, pale, u_fog * smoothstep(0.9, 0.0, h) * (0.35 + 0.6 * mist));
  }

  // cloud, lit from the sun's side: a point is bright where the cloud thins toward the sun
  float dens = 0.0;
  if (u_cover > 0.001) {
    float field = cloudField(p);
    float edge = mix(0.78, 0.12, u_cover);
    dens = smoothstep(edge, edge + 0.26, field) * smoothstep(0.0, 0.1, u_cover);
    dens *= smoothstep(0.0, 0.12, h); // thins into the haze at the horizon
    float heavy = smoothstep(0.5, 0.95, u_cover);
    vec2 sunward = normalize(u_sun - px + vec2(0.0001));
    float beyond = cloudField(cloudAt(uv + sunward * vec2(0.04 / aspect, 0.04), aspect));
    float lit = clamp(0.55 + (field - beyond) * 2.6 + heavy * (sheet - 0.5) * 1.5, 0.0, 1.0);
    float airLum = lum(col);
    vec3 bright = under(lin(u_cloudLit) * (1.0 + 0.5 * exp(-r * 2.6) * u_glow), col, airLum, capCloud);
    vec3 dark = under(lin(u_cloudShade), col, airLum, capCloud * 0.66);
    col = mix(col, mix(dark, bright, lit), dens * mix(0.85, 0.96, open));
  }

  // closer to the sun, and the sun itself: as much of it as gets through the cloud
  float through = 1.0 - 0.92 * dens;
  float close = reach * max(exp(-r * 9.0), band * 0.7) * through;
  col = mix(col, pale, clamp(close * 1.4, 0.0, 0.9));
  col = mix(col, near, smoothstep(0.3, 1.0, close) * 0.9);
  col += near * u_core * u_glow * 2.4 * exp(-r * 40.0) * through;

  // stars, where the night is clear
  if (u_stars > 0.001) {
    float stars = starSheet(css, 30.0, 0.9, 1.65, 0.0) + starSheet(css, 13.0, 0.7, 1.0, 40.0) * 0.45;
    col += vec3(0.82, 0.92, 1.0) * stars * u_stars * (1.0 - dens) * smoothstep(0.04, 0.35, h) * 0.9;
  }

  // rain and snow
  if (u_rain > 0.001) {
    float slant = clamp(u_wind.x * 14.0, -0.5, 0.5);
    float strokes = rainSheet(css, 7.0, 2.6, slant, 1.0, fall) * 0.55 + rainSheet(css, 12.0, 1.9, slant, 2.0, fall) * 0.45;
    col += vec3(0.7, 0.8, 1.0) * strokes * u_rain * 0.13 * mix(0.55, 1.0, open);
  }
  if (u_snow > 0.001) {
    float flakes = snowSheet(css, 10.0, 0.9, 1.0, fall) * 0.5 + snowSheet(css, 17.0, 0.6, 2.0, fall) * 0.7 + snowSheet(css, 28.0, 0.4, 3.0, fall) * 0.8;
    col += vec3(0.9, 0.94, 1.0) * flakes * u_snow * 0.2 * mix(0.55, 1.0, open);
  }

  // whatever is still over the limit is brought down to it
  float L = lum(col);
  col *= mix(1.0, cap / max(L, 0.0001), smoothstep(cap * 0.9, cap * 1.25, L));

  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (hash(px + u_seed * 3.1) - 0.5) * (2.2 / 255.0); // grain: the same on every frame

  gl_FragColor = vec4(col, 1.0);
}
`
