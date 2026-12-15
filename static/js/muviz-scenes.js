/* ═══════════════════════════════════════════════
   MUVIZ SCENES — GLSL scene library
   Every scene is a fragment shader body that
   implements `vec3 scene(vec2 p)` in linear HDR.
   p is centred, aspect-correct (y in -0.5..0.5).
   ═══════════════════════════════════════════════ */

(function () {
    'use strict';

    const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uDt;
uniform float uFlow;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uEnergy;
uniform float uKick;
uniform float uBeat;
uniform float uBeatAge;
uniform float uCentroid;
uniform float uHat;        // hi-hat / cymbal transients (sparkle)
uniform float uIntensity;  // section trend, 1 = normal, >1 chorus/drop
uniform float uDrop;       // decays from 1 after a detected drop
uniform float uPhase;      // 0..1 position inside the current beat
uniform float uSeed;
uniform vec3 uPal[4];
uniform sampler2D uSpectrum;
uniform sampler2D uWave;
uniform sampler2D uHistory;
uniform sampler2D uPrev;
uniform sampler2D uArt;
uniform float uHasArt;
uniform float uHistoryHead;

#define PI 3.14159265
#define TAU 6.28318531

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3. - 2. * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x),
               mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}

// Rotated, detuned octaves avoid the grid artefacts of plain value noise.
float fbm(vec2 p) {
    float v = 0.;
    float a = .5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = m * p;
        a *= .5;
    }
    return v * 1.067;
}

float fbm3(vec2 p) {
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    float v = .5 * noise(p);
    p = m * p;
    v += .25 * noise(p);
    p = m * p;
    v += .125 * noise(p);
    return v * 1.143;
}

mat2 rot(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c);
}

// Palette by role, never cycling hues: 0 = body colour, .6 = light,
// 1 = highlight. Brightness comes from intensity, not extra saturation.
vec3 pal(float t) {
    t = clamp(t, 0., 1.);
    vec3 c = mix(uPal[1], uPal[2], smoothstep(0., .6, t));
    return mix(c, uPal[3], smoothstep(.6, 1., t));
}

// Anti-aliased hairline: d in pixels, w = half width in pixels.
float hairline(float d, float w) {
    return 1. - smoothstep(w - .6, w + .6, abs(d));
}

float spec(float x) {
    return texture(uSpectrum, vec2(clamp(x, 0., 1.) * (95. / 96.) + .5 / 96., .5)).r;
}

float wave(float x) {
    return texture(uWave, vec2(clamp(x, 0., 1.) * (511. / 512.) + .5 / 512., .5)).r;
}

// age: 0 = newest row, 1 = oldest row.
float hist(float x, float age) {
    float row = uHistoryHead - clamp(age, 0., 1.) * 126.;
    return texture(uHistory, vec2(clamp(x, 0., 1.) * (95. / 96.) + .5 / 96., (row + .5) / 128.)).r;
}

vec3 artColor(vec2 uv) {
    vec3 c = texture(uArt, clamp(uv, 0., 1.)).rgb;
    return pow(c, vec3(2.2));
}
`;

    const MAIN = `
void main() {
    vec2 p = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
    vec3 c = scene(p);
    fragColor = vec4(clamp(c, 0., 64.), 1.);
}
`;

    // ── 1. Halo — album art as a glass disc ringed by spectrum hairlines ──
    // One focal point; the spectrum and the rim light are the only things
    // that react. Dust drifts slowly in three depth layers for parallax.
    const SINGULARITY = `
vec3 dust(vec2 p) {
    vec3 acc = vec3(0);
    for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float depth = 1. + fi * 1.6;
        vec2 q = p * (9. + fi * 7.) + vec2(uFlow * .05 / depth, uFlow * .02 / depth) + fi * 17.3 + uSeed;
        vec2 id = floor(q);
        float h = hash12(id);
        vec2 o = hash22(id + 4.1) - .5;
        float d = length(fract(q) - .5 - o * .6) * uRes.y / (9. + fi * 7.);
        float size = .55 + h * .9 - fi * .15;
        float tw = .55 + .45 * sin(uTime * (.6 + h * 1.4) + h * 40.) + uHat * .5 * step(.7, h);
        acc += step(.86, h) * smoothstep(size + .8, 0., d) * tw * (.32 / depth);
    }
    return acc * mix(uPal[3], uPal[2], .3);
}

vec3 scene(vec2 p) {
    float r = length(p);
    float px = 1. / uRes.y;

    // Ground: near-black with a faint, slow nebula in the body colour.
    vec3 col = uPal[0] * .55;
    float neb = fbm(p * 1.6 * rot(uFlow * .006) + vec2(uFlow * .012, 0.) + uSeed * 7.);
    float neb2 = fbm(p * 3.1 - neb * 1.4 + 3.7);
    col += uPal[1] * .07 * smoothstep(.45, .95, neb) * (.7 + .3 * neb2) * (.8 + .4 * uIntensity);
    col += dust(p);

    float R = .158 + uKick * .004;

    // Soft halo that breathes with the bass level.
    col += pal(.25) * exp(-max(r - R, 0.) * 7.5) * step(R, r) * (.05 + uBass * .3);

    // Spectrum hairlines, bass at the top, mirrored left/right.
    float ang = atan(p.x, p.y);
    float x = abs(ang) / PI;
    float N = 84.;
    float cell = x * N;
    float xc = (floor(cell) + .5) / N;
    float v = spec(xc * .84);
    float inner = R + .028;
    float len = .003 + v * .17;
    float dpx = abs(fract(cell) - .5) / N * PI * r * uRes.y;
    float line = hairline(dpx, .7);
    float radial = smoothstep(inner - px, inner + px, r) * smoothstep(inner + len + px, inner + len - px, r);
    float tipFade = 1. - .55 * smoothstep(inner, inner + len, r);
    col += pal(.3 + v * .7) * line * radial * tipFade * (.35 + v * 2.6);

    // A quiet reference circle the peaks reach towards.
    col += uPal[2] * hairline((r - (inner + .19)) * uRes.y, .5) * .07;

    // The disc: album art with a little spherical lensing and studio light.
    vec2 q = p / R;
    float q2 = dot(q, q);
    float mask = smoothstep(R + px, R - px, r);
    // Evaluated for every pixel (no per-pixel branch) so the mipmapped art
    // lookup keeps valid derivatives.
    {
        float z = sqrt(max(0., 1. - q2));
        vec3 n = vec3(q, z);
        vec3 disc;
        if (uHasArt > .5) {
            vec2 auv = (q * rot(uFlow * .015)) * (1. - .1 * (1. - z)) * .5 + .5;
            disc = artColor(auv);
        } else {
            vec2 w = q * rot(uFlow * .05);
            float f1 = fbm(w * 1.3 + uFlow * .03);
            float f2 = fbm(w * 2.4 - f1 * 1.8);
            disc = mix(uPal[1] * .35, uPal[2] * .9, f2) * (.5 + f1);
        }
        float diffuse = .72 + .28 * dot(n, normalize(vec3(-.45, .55, .7)));
        disc *= diffuse;
        // Soft specular highlight, top-left.
        vec2 hl = q - vec2(-.38, .42);
        disc += uPal[3] * .04 * exp(-dot(hl, hl) * 12.);
        // Fresnel rim: the kick lands here, nowhere else.
        disc += mix(uPal[2], uPal[3], .5) * pow(1. - z, 4.) * (.1 + uKick * .8);
        col = mix(col, disc, mask);
    }
    // Contact shadow just outside the disc separates it from the halo.
    col *= mix(1., .55, smoothstep(R + .02, R, r) * (1. - mask));
    return col;
}
`;

    // ── 2. Tunnel — rings of sound receding into the dark ──
    // Each ring is one moment of the spectrum (angle = frequency, mirrored).
    // New rings are born near you and drift away as they age, so the song
    // leaves a trail down the tunnel. Faint rails give the walls structure.
    const HYPERDRIVE = `
vec3 scene(vec2 p) {
    vec2 c = p - vec2(sin(uFlow * .11) * .04, cos(uFlow * .083) * .025);
    c *= rot(sin(uFlow * .05) * .2);
    float r = max(length(c), 1e-3);
    float a = atan(c.x, c.y);
    float band = abs(a) / PI;
    float z = .2 / r;

    vec3 col = uPal[0] * .35;
    float fog = exp(-(z - .5) * .16);

    // Rings: evenly spaced in depth, drifting away with the music's clock.
    // The nearest ring starts beyond the screen corners (r > 1.1), so rings
    // sweep in from the edges of any aspect ratio, fast near you and slowing
    // as they fall towards the vanishing point.
    float z0 = .17;
    float dz = .45;
    float drift = fract(uFlow * .7);
    float k = floor((z - z0) / dz - drift + .5);
    float zk = z0 + (k + drift) * dz;
    float rk = .2 / max(zk, .05);
    float age = clamp((zk - z0) / 9., 0., 1.);
    float h = hist(band * .82, age);
    // Loud bands push their part of the ring outward a touch.
    float ringPx = abs(r - rk * (1. + h * .045)) * uRes.y;
    float spacingPx = (.2 / zk - .2 / (zk + dz)) * uRes.y;
    float visible = smoothstep(2.5, 6., spacingPx) * step(z0, zk);
    // Near rings are drawn thicker, as they would be in perspective.
    float near = clamp(.45 / zk - 1., 0., 2.);
    float ring = hairline(ringPx, .75 + near * .9) * visible;
    // A floor bright enough that sparse music (spoken rap, quiet intros)
    // still draws legible rings; loud bands climb towards the highlight.
    col += pal(.38 + h * .62) * ring * (.34 + h * 1.3 + h * h * 1.3) * fog;

    // Rails, 12 around, give the walls structure; stronger near the viewer.
    float railCell = fract(a / TAU * 12. + .5);
    float railPx = abs(railCell - .5) / 12. * TAU * r * uRes.y;
    float railSpacing = TAU * r / 12. * uRes.y;
    col += uPal[1] * hairline(railPx, .5 + near * .4) * smoothstep(6., 14., railSpacing)
         * (.045 + .05 * smoothstep(.25, .9, r)) * fog;
    // The walls catch a little light near you, so the frame never reads empty.
    col += uPal[1] * .028 * smoothstep(.3, 1.1, r) * (.6 + uEnergy);

    // The vanishing point stays dark; a low glow sits around it.
    col *= smoothstep(.0, .1, r);
    col += uPal[1] * .035 / (r * r * 70. + .5) * (.5 + uBass);
    return col;
}
`;

    // ── 3. Aurora — layered curtains of light over a mirrored sea ──
    // Three curtain layers at different depths (parallax, size, brightness).
    // Each has folds (x is warped back on itself), a crisp bright lower
    // edge, a tall soft fade upward and fine vertical rays. Most of the
    // frame stays dark sky.
    const AURORA = `
vec3 curtainLayer(vec2 p, float k, float horizon) {
    float depth = 1. + k * .6;
    float t = uFlow * .05 / depth;
    float x = p.x * depth + k * 3.7 + uSeed * 5.;
    float xw = x + .22 * sin(x * 1.1 + t * 2.) + .15 * (noise(vec2(x * .9, t)) - .5);
    float y0 = horizon + (.14 + k * .06) / depth * 1.3
             + (.04 * sin(xw * 3.3 + t * 2. + k) + .022 * sin(xw * 7.1 - t * 1.4)) / depth
             + .07 * (noise(vec2(xw * 1.6 + 7., t * .7)) - .5);
    float dy = (p.y - y0) * depth;
    float H = .15 + .12 * noise(vec2(xw * .7, t * .5 + k));
    float body = smoothstep(-.003 * depth, .002, dy) * exp(-max(dy, 0.) / H);
    float rays = noise(vec2(xw * 34., t * 1.5 + k * 9.));
    rays = .25 + .75 * rays * rays;
    // Distinct curtains with dark gaps between them, not a uniform wall.
    // The bright patches evolve (they don't just slide), brightening and
    // fading the way real aurora pulses, so a dim arrangement never lingers
    // for long while the curtain shapes keep their slow drift.
    float tc = uFlow * .09 / depth;
    float clump = smoothstep(.36, .74, noise(vec2(xw * 1.7 - tc * .5, k * 4.1 + tc * 1.2)))
                * (.5 + .5 * smoothstep(.25, .6, noise(vec2(xw * .55 + tc * .3, k * 7.7 - tc * .7))));
    clump *= .55 + .45 * smoothstep(.3, .7, noise(vec2(xw * 1.9 + tc, k * 2.3 + tc * .9)));
    float h = clamp(dy / (H * 1.6), 0., 1.);
    // Upper curtain keeps some of the light colour so dark body hues
    // (deep teal, navy) don't vanish into the sky.
    vec3 tint = mix(uPal[2], mix(uPal[1], uPal[2], .3), smoothstep(.05, .7, h));
    tint += uPal[3] * .45 * exp(-max(dy, 0.) * 90.);
    return tint * body * rays * clump / (depth * depth * depth);
}

vec3 scene(vec2 p) {
    float horizon = -.17;
    bool water = p.y < horizon;
    vec2 q = p;
    if (water) {
        float d = horizon - p.y;
        q.y = horizon + d * 1.12;
        q.x += sin(d * 90. - uTime * 1.3) * .0035 * (1. + d * 6.);
    }

    // Overall energy leads (bass-light songs still glow); bass is an accent.
    float level = .8 + uEnergy * .6 + uBass * .25 + (uIntensity - 1.) * .25 + uDrop * .25;
    float sy = q.y - horizon;

    vec3 col = mix(uPal[0] * .9, uPal[0] * .2, smoothstep(0., .55, sy));
    col += uPal[1] * .035 * exp(-sy * 12.);

    // Stars, two sizes; hi-hats make a few of them glint.
    for (int i = 0; i < 2; i++) {
        float sc = 120. + float(i) * 150.;
        vec2 sp = q * sc + float(i) * 31.7;
        vec2 id = floor(sp);
        float hs = hash12(id);
        vec2 o = hash22(id) - .5;
        float d = length(fract(sp) - .5 - o * .5) * uRes.y / sc;
        float tw = .6 + .4 * sin(uTime * (1. + hs * 2.) + hs * 60.) + uHat * .7 * step(.996, hs);
        col += uPal[3] * step(.992 - float(i) * .003, hs) * smoothstep(1.2, 0., d) * tw
             * (.5 - float(i) * .2) * smoothstep(.0, .12, sy);
    }

    vec3 aur = vec3(0);
    for (int k = 0; k < 3; k++) aur += curtainLayer(q, float(k), horizon);
    col += aur * level * 2.2;

    if (water) {
        float d = horizon - p.y;
        float ripple = noise(vec2(p.x * 14., d * 60. - uTime * .8));
        col *= .42 + .2 * ripple;
        col *= smoothstep(.45, 0., d) * .75 + .25;
    }
    // A thin line of light where the sea meets the sky.
    col += uPal[2] * .06 * exp(-abs(p.y - horizon) * uRes.y * .35);
    return col;
}
`;

    // ── 4. Mandala — domain-warped marbling in a six-way mirror ──
    // Domain warping after Inigo Quilez ("warp", iquilezles.org): colour
    // comes from the intermediate warp fields. Mirrored folds keep seams
    // continuous.
    const KALEIDO = `
vec3 scene(vec2 p) {
    float r0 = length(p);
    vec2 q = p * rot(uFlow * .025);
    float seg = TAU / 6.;
    float a = mod(atan(q.y, q.x), seg);
    a = abs(a - seg * .5);
    q = vec2(cos(a), sin(a)) * length(q);

    vec2 s = q * 2.6 + uSeed;
    float t = uFlow * .04;
    vec2 w1 = vec2(fbm3(s + vec2(0., t)), fbm3(s + vec2(5.2, 1.3) - t));
    float warp = 3.2 + (uIntensity - 1.) * .8;
    vec2 w2 = vec2(fbm(s + warp * w1 + vec2(1.7, 9.2) + t * .5),
                   fbm(s + warp * w1 + vec2(8.3, 2.8) - t * .4));
    float f = fbm(s + warp * w2);

    // Mostly ground; the body colour only where the field folds up,
    // light where folds overlap, highlight in thin veins.
    vec3 col = uPal[0] * .7;
    col = mix(col, uPal[1] * .4, smoothstep(.34, .72, f));
    col = mix(col, uPal[2] * .5, smoothstep(.55, .88, f) * smoothstep(.3, .75, w2.y));
    // Contour veins where the warped field crosses two levels.
    float vein = (1. - smoothstep(0., .01, abs(f - .5))) + .6 * (1. - smoothstep(0., .008, abs(f - .68)));
    col += uPal[3] * vein * (.06 + uMid * .4);

    col *= .6 + uEnergy * .45;
    // Centre-weighted: the edges fall away into darkness.
    col *= smoothstep(.85, .05, r0);
    return col;
}
`;

    // ── 5. Ridgeline — the "Unknown Pleasures" pulsar plot, live ──
    // Spectrum history as stacked hairlines; each front line occludes the
    // ones behind it. Newest at the front, ageing towards the back. Only
    // the lower half of the spectrum is used so ridges stay smooth, and
    // each line's centre wanders a little so the plot never mirrors.
    const HORIZON = `
float ridge(float x, float age, float fi) {
    float xs = x + .16 * sin(fi * .61 + uFlow * .07) + .05 * sin(fi * 1.7);
    float ax = abs(xs);
    float win = smoothstep(1.05, .2, abs(x)) * smoothstep(1.2, .15, ax);
    float h = hist(ax * .42, age);
    float detail = noise(vec2(x * 9. + fi * 3.7, fi * 1.31 + uSeed * 9.)) - .5;
    return win * (h * .15 + detail * .006 * (.4 + h * 2.));
}

vec3 scene(vec2 p) {
    vec3 col = uPal[0] * .5;
    // Faint backlight behind the plot breathes with the bass.
    col += uPal[1] * .04 * exp(-dot(p - vec2(0., .05), p - vec2(0., .05)) * 7.) * (.6 + uBass);

    // Wider on wide screens, never crowding the sides of a narrow one.
    float halfW = min(.44, uRes.x / uRes.y * .5 - .09);
    float x = p.x / halfW;
    float spacing = .0142;
    float base0 = -.36;
    // Skip pixels that no line can reach.
    if (abs(x) < 1. && p.y < base0 + 45. * spacing + .18) {
        for (int i = 0; i < 46; i++) {
            float fi = float(i);
            float age = fi / 45. * .92;
            float base = base0 + fi * spacing;
            float top = base + ridge(x, age, fi);
            if (p.y < top) {
                float d = (top - p.y) * uRes.y;
                if (d < 3.) {
                    // Slope correction only near the line, keeps it even width.
                    float e = .004;
                    float slope = (base + ridge(x + e, age, fi) - top) / (e * halfW);
                    d /= sqrt(1. + slope * slope);
                }
                float depthFade = 1. - age * .6;
                float lit = .6 + .4 * smoothstep(.01, .08, top - base);
                vec3 lc = mix(uPal[2], uPal[3], .7) * lit * depthFade * (1. + uDrop * .5);
                col = mix(uPal[0] * .25, lc, hairline(d, .85));
                break;
            }
        }
    }
    return col;
}
`;

    // ── 6. Echo — MilkDrop-style feedback, done carefully ──
    // Zoom varies with radius for depth (MilkDrop's zoomexp), decay is
    // frame-rate independent with a small subtractive floor (Geiss), an
    // unsharp mask fights resampling blur, the centre is darkened so the
    // zoom never saturates, and a soft limit keeps HDR energy bounded.
    const ECHO = `
vec3 scene(vec2 p) {
    vec2 uv = gl_FragCoord.xy / uRes;
    float aspect = uRes.x / uRes.y;
    vec2 c = (uv - .5) * vec2(aspect, 1.);
    float rad = clamp(length(c) / .9, 0., 1.);

    float zoom = 1.011 + uBass * .009;
    float zr = pow(zoom, pow(1.2, rad * 2. - 1.));
    float ang = .0035 * sin(uFlow * .19) + .0012;
    vec2 w = rot(ang) * c / zr;
    w += .0016 * vec2(sin(c.y * 6.3 + uFlow * .41), cos(c.x * 5.1 - uFlow * .37));
    w = w / vec2(aspect, 1.) + .5;

    vec2 px = 1. / uRes;
    vec3 prev = texture(uPrev, w).rgb;
    vec3 blur = (texture(uPrev, w + vec2(px.x, 0.)).rgb + texture(uPrev, w - vec2(px.x, 0.)).rgb
               + texture(uPrev, w + vec2(0., px.y)).rgb + texture(uPrev, w - vec2(0., px.y)).rgb) * .25;
    prev = max(prev + (prev - blur) * .3, 0.);

    float frames = uDt * 60.;
    vec3 col = max(prev * pow(.972, frames) - .002 * frames, 0.);
    col *= mix(.93, 1., smoothstep(0., .22, length(c)));
    // Trails drift towards the palette's body hue as they age: fresh ink is
    // light, old echoes take the body colour. Luminance is preserved, so the
    // drift recolours the trails without draining their energy.
    vec3 lw = vec3(.2126, .7152, .0722);
    vec3 bodyHue = uPal[1] / max(dot(uPal[1], lw), 1e-3);
    col = mix(col, bodyHue * dot(col, lw), min(.02 * frames, .15));

    // Inject: a waveform ring, and a fainter counter-rotating inner one.
    float r = length(p);
    float x = abs(atan(p.x, p.y)) / PI;
    float R = .21 + uBass * .03;
    float rw = R + wave(x) * .07 * (.4 + uEnergy);
    vec3 ink = pal(.5 + .22 * sin(uFlow * .07));
    col += ink * hairline((r - rw) * uRes.y, .9) * (.28 + uEnergy * .95);
    vec2 pr = p * rot(-uFlow * .1);
    float x2 = abs(atan(pr.x, pr.y)) / PI;
    float rw2 = R * .45 + wave(1. - x2) * .03 * (.4 + uEnergy);
    col += uPal[3] * hairline((r - rw2) * uRes.y, .7) * (.08 + uKick * .5);

    // Knee, not a global squash: this output feeds back every frame, so only
    // the hot pile-ups (> 1.2) are compressed. Ordinary trails decay as set
    // above, and highlights stay short of the tonemapper's bleaching shoulder.
    vec3 over = max(col - 1.2, 0.);
    return col - over + over / (1. + over * .6);
}
`;

    const SCENES = [
        { id: 'singularity', name: 'Halo', icon: '◉', feedback: false, body: SINGULARITY },
        { id: 'hyperdrive', name: 'Tunnel', icon: '⟁', feedback: false, body: HYPERDRIVE },
        { id: 'aurora', name: 'Aurora', icon: '≋', feedback: false, body: AURORA },
        { id: 'kaleido', name: 'Mandala', icon: '✺', feedback: false, body: KALEIDO },
        { id: 'horizon', name: 'Ridgeline', icon: '≡', feedback: false, body: HORIZON },
        { id: 'echo', name: 'Echo', icon: '◎', feedback: true, body: ECHO },
    ];

    // Slots: [ground, body, light, highlight]. Restrained, film-like
    // palettes: one or two hues plus warm or cool near-white, never a rainbow.
    const PALETTES = [
        { id: 'ember', name: 'Ember', colors: ['#0c0706', '#b8431f', '#f0a04b', '#fbe7c6'] },
        { id: 'nocturne', name: 'Nocturne', colors: ['#05090b', '#27757e', '#e3a548', '#f3ead7'] },
        { id: 'tide', name: 'Tide', colors: ['#03080d', '#396aa7', '#5fb7c4', '#e6f1ee'] },
        { id: 'boreal', name: 'Boreal', colors: ['#030807', '#1d8a63', '#8fdcbc', '#e4ecff'] },
        { id: 'velvet', name: 'Velvet', colors: ['#09050b', '#984a75', '#d9566b', '#f6d5b8'] },
        { id: 'dusk', name: 'Dusk', colors: ['#08051a', '#6f53b6', '#e07a68', '#ffcf9e'] },
        { id: 'glacier', name: 'Glacier', colors: ['#04070c', '#4a6fa5', '#a8c5e2', '#f4f7fb'] },
        { id: 'silver', name: 'Silver', colors: ['#060606', '#6f6a64', '#d8d2c8', '#fff8ec'] },
    ];

    window.MUVIZ_SCENE_LIBRARY = {
        common: COMMON,
        main: MAIN,
        scenes: SCENES,
        palettes: PALETTES,
    };
})();
