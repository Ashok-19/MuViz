/* ═══════════════════════════════════════════════
   MUVIZ RENDERER — WebGL2 cinematic visual engine
   Scene pass (HDR) → optional crossfade → bloom
   → composite (aberration, tonemap, vignette, grain).
   ═══════════════════════════════════════════════ */

(function () {
    'use strict';

    const LIB = window.MUVIZ_SCENE_LIBRARY;

    const VERT = `#version 300 es
out vec2 vUv;
void main() {
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    vUv = p;
    gl_Position = vec4(p * 2. - 1., 0., 1.);
}
`;

    const POST_HEADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3. - 2. * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x),
               mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
`;

    // Energy-conserving bloom (Jimenez, "Next Generation Post Processing in
    // Call of Duty: Advanced Warfare"): no hard threshold, so glow scales with
    // emitted energy. The first downsample uses a Karis average to keep tiny
    // HDR sparks from flickering into big blotches.
    const DOWN_FRAG = POST_HEADER + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uPrefilter;
float karis(vec3 c) { return 1. / (1. + dot(c, vec3(.2126, .7152, .0722))); }
void main() {
    vec2 o = uTexel;
    vec3 a = texture(uSrc, vUv).rgb;
    vec3 b = texture(uSrc, vUv - o).rgb;
    vec3 c = texture(uSrc, vUv + o).rgb;
    vec3 d = texture(uSrc, vUv + vec2(o.x, -o.y)).rgb;
    vec3 e = texture(uSrc, vUv - vec2(o.x, -o.y)).rgb;
    vec3 s;
    if (uPrefilter > .5) {
        a = min(a, vec3(32.)); b = min(b, vec3(32.)); c = min(c, vec3(32.));
        d = min(d, vec3(32.)); e = min(e, vec3(32.));
        float wa = karis(a) * 4., wb = karis(b), wc = karis(c), wd = karis(d), we = karis(e);
        s = (a * wa + b * wb + c * wc + d * wd + e * we) / (wa + wb + wc + wd + we);
    } else {
        s = (a * 4. + b + c + d + e) * .125;
    }
    fragColor = vec4(s, 1.);
}
`;

    const UP_FRAG = POST_HEADER + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uWeight;
void main() {
    vec2 o = uTexel;
    vec3 s = texture(uSrc, vUv + vec2(-o.x * 2., 0.)).rgb;
    s += texture(uSrc, vUv + vec2(-o.x, o.y)).rgb * 2.;
    s += texture(uSrc, vUv + vec2(0., o.y * 2.)).rgb;
    s += texture(uSrc, vUv + vec2(o.x, o.y)).rgb * 2.;
    s += texture(uSrc, vUv + vec2(o.x * 2., 0.)).rgb;
    s += texture(uSrc, vUv + vec2(o.x, -o.y)).rgb * 2.;
    s += texture(uSrc, vUv + vec2(0., -o.y * 2.)).rgb;
    s += texture(uSrc, vUv + vec2(-o.x, -o.y)).rgb * 2.;
    fragColor = vec4(s / 12. * uWeight, 1.);
}
`;

    // Scene transition: a luma-keyed dissolve. The incoming scene's bright
    // features arrive first, guided by soft noise, with a slight push-in;
    // no glowing seams.
    const MIX_FRAG = POST_HEADER + `
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uT;
uniform vec2 uRes;
void main() {
    vec2 p = vUv * vec2(uRes.x / uRes.y, 1.);
    float n = vnoise(p * 2.2) * .7 + vnoise(p * 7.) * .3;
    vec2 ua = (vUv - .5) * (1. - uT * .05) + .5;
    vec2 ub = (vUv - .5) * (1.04 - uT * .04) + .5;
    vec3 a = texture(uA, ua).rgb;
    vec3 b = texture(uB, ub).rgb;
    float lb = dot(b, vec3(.2126, .7152, .0722));
    float key = clamp(n * .55 + (1. - clamp(lb, 0., 1.)) * .45, 0., 1.);
    float w = .22;
    float t = uT * (1. + w) - w * .5;
    float m = smoothstep(key - w, key + w, t);
    fragColor = vec4(mix(a, b, m), 1.);
}
`;
    // Final grade. AgX (Troy Sobotka; minimal fit by Benjamin Wrensch) instead
    // of a per-channel ACES fit: saturated emissive colours roll off towards
    // white gracefully instead of skewing to pure primaries ("notorious six").
    const COMPOSITE_FRAG = POST_HEADER + `
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStr;
uniform float uTime;
uniform float uGrain;
uniform float uAberration;
uniform float uExposure;
uniform float uVignette;
uniform vec2 uRes;
uniform vec3 uShadowTint;

vec3 agxContrast(vec3 x) {
    vec3 x2 = x * x;
    vec3 x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4
         - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232;
}
vec3 agx(vec3 v) {
    const mat3 inset = mat3(
        .842479062253094, .0423282422610123, .0423756549057051,
        .0784335999999992, .878468636469772, .0784336,
        .0792237451477643, .0791661274605434, .879142973793104);
    const mat3 outset = mat3(
        1.19687900512017, -.0528968517574562, -.0529716355144438,
        -.0980208811401368, 1.15190312990417, -.0980434501171241,
        -.0990297440797205, -.0989611768448433, 1.15107367264116);
    const float minEv = -12.47393;
    const float maxEv = 4.026069;
    v = inset * max(v, vec3(1e-10));
    v = clamp(log2(v), minEv, maxEv);
    v = (v - minEv) / (maxEv - minEv);
    v = agxContrast(v);
    // Gentle "punchy" look: restores contrast and colour AgX trades away.
    v = pow(max(v, 0.), vec3(1.18));
    float l2 = dot(v, vec3(.2126, .7152, .0722));
    v = l2 + 1.22 * (v - l2);
    return clamp(outset * v, 0., 1.);
}

void main() {
    vec2 uv = vUv;
    vec2 d = uv - .5;
    // Lateral aberration grows with radius, about 1px at the corners, so
    // hairlines stay clean.
    vec2 ca = d * (uAberration * 2. / uRes.x);
    vec3 col = vec3(
        texture(uScene, uv + ca).r,
        texture(uScene, uv).g,
        texture(uScene, uv - ca).b
    );
    vec3 bloom = texture(uBloom, uv).rgb;
    col = mix(col, bloom, uBloomStr);
    // A whisper of warm halation around the brightest light, like film.
    col += bloom * vec3(1., .42, .16) * uBloomStr * .35;
    col *= uExposure;

    float vig = 1. - dot(d * vec2(uRes.x / uRes.y * .62, 1.), d * vec2(uRes.x / uRes.y * .62, 1.)) * 1.35;
    col *= mix(1. - uVignette, 1., clamp(vig, 0., 1.));

    col = agx(col);
    // Split tone: tint only the deep shadows towards the palette's base colour.
    float lum = dot(col, vec3(.2126, .7152, .0722));
    col += uShadowTint * (1. - smoothstep(0., .35, lum)) * .035;

    // Monochrome, mid-tone weighted grain (film is least visible in deep
    // blacks and clipped whites), re-seeded every frame.
    float g = hash12(gl_FragCoord.xy + fract(uTime * 7.31) * 517.) - .5;
    col += g * uGrain * (.35 + .65 * smoothstep(0., .25, lum) * (1. - smoothstep(.65, 1., lum)));
    // Triangular dither at +/-1 LSB removes banding in dark gradients.
    float t = hash12(gl_FragCoord.xy * 1.37 + fract(uTime * 3.17) * 211.)
            + hash12(gl_FragCoord.xy * .91 + fract(uTime * 5.71) * 97.) - 1.;
    col += t / 255.;
    fragColor = vec4(col, 1.);
}
`;

    const BLOOM_LEVELS = 5;

    function hexToRgb(hex) {
        const clean = String(hex || '').replace('#', '');
        const value = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16) || 0;
        return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
    }

    function toLinear(rgb) {
        return rgb.map(c => Math.pow(Math.max(0, Math.min(1, c)), 2.2));
    }

    function rgbToHsv(r, g, b) {
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const d = max - min;
        let h = 0;
        if (d > 1e-5) {
            if (max === r) h = ((g - b) / d) % 6;
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h /= 6;
            if (h < 0) h += 1;
        }
        return [h, max === 0 ? 0 : d / max, max];
    }

    function hsvToRgb(h, s, v) {
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (((i % 6) + 6) % 6) {
            case 0: return [v, t, p];
            case 1: return [q, v, p];
            case 2: return [p, v, t];
            case 3: return [p, q, v];
            case 4: return [t, p, v];
            default: return [v, p, q];
        }
    }

    // ── OKLab / OKLCH (Björn Ottosson) ────────────────────────────
    // Perceptual colour space: lets us keep an artwork's hues while choosing
    // lightness and chroma by role, so palettes never come out muddy.
    function srgbToLinear1(c) {
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    function linearToSrgb1(c) {
        return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    }

    function srgbToOklch(r, g, b) {
        const lr = srgbToLinear1(r), lg = srgbToLinear1(g), lb = srgbToLinear1(b);
        const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
        const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
        const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
        const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
        const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
        const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
        let h = Math.atan2(B, A) / (Math.PI * 2);
        if (h < 0) h += 1;
        return [L, Math.hypot(A, B), h];
    }

    function oklchToLinear(L, C, h) {
        const a = C * Math.cos(h * Math.PI * 2);
        const b = C * Math.sin(h * Math.PI * 2);
        const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
        const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
        const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
        return [
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
        ];
    }

    /** OKLCH → sRGB 0..1, reducing chroma until the colour fits the gamut. */
    function oklchToSrgb(L, C, h) {
        let lo = 0;
        let hi = C;
        let rgb = oklchToLinear(L, C, h);
        const inGamut = c => c.every(v => v >= -1e-4 && v <= 1.0001);
        if (!inGamut(rgb)) {
            for (let i = 0; i < 18; i += 1) {
                const mid = (lo + hi) / 2;
                if (inGamut(oklchToLinear(L, mid, h))) lo = mid; else hi = mid;
            }
            rgb = oklchToLinear(L, lo, h);
        }
        return rgb.map(v => linearToSrgb1(Math.max(0, Math.min(1, v))));
    }

    function hueDistance(a, b) {
        const d = Math.abs(a - b) % 1;
        return Math.min(d, 1 - d);
    }

    /** Build a role-based palette from hues: [ground, body, light, highlight]. */
    function paletteFromHues(primary, secondary, chromaScale) {
        const k = chromaScale;
        return [
            oklchToSrgb(0.13, 0.03 * k, primary),
            oklchToSrgb(0.6, 0.15 * k, primary),
            oklchToSrgb(0.78, 0.12 * k, secondary),
            oklchToSrgb(0.95, 0.035 * k, secondary),
        ];
    }

    /**
     * Read album art and derive palettes from its hues only.
     * Returns the main palette (sRGB arrays) with an `alt` variant that swaps
     * the hue roles, or null when the art is essentially grey.
     */
    function paletteFromImage(image) {
        try {
            const size = 48;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(image, 0, 0, size, size);
            const data = ctx.getImageData(0, 0, size, size).data;

            const BINS = 36;
            const weight = new Float32Array(BINS);
            const chroma = new Float32Array(BINS);
            let total = 0;
            let colourful = 0;

            for (let i = 0; i < data.length; i += 4) {
                const [L, C, h] = srgbToOklch(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
                total += 1;
                if (L < 0.18 || C < 0.035) continue;
                // Favour saturated, reasonably lit pixels over large dull areas.
                const w = C * C * Math.min(1, L * 1.4);
                const bin = Math.min(BINS - 1, Math.floor(h * BINS));
                weight[bin] += w;
                chroma[bin] += C * w;
                colourful += 1;
            }

            if (colourful < total * 0.04) return null;

            // Smooth the hue histogram a little so one hue split across two
            // bins still wins.
            const smooth = new Float32Array(BINS);
            for (let i = 0; i < BINS; i += 1) {
                smooth[i] = weight[i] * 0.5
                    + weight[(i + 1) % BINS] * 0.25
                    + weight[(i + BINS - 1) % BINS] * 0.25;
            }
            const order = Array.from(smooth.keys()).sort((a, b) => smooth[b] - smooth[a]);
            const hueOf = bin => (bin + 0.5) / BINS;
            const primaryBin = order[0];
            const primary = hueOf(primaryBin);
            let secondary = null;
            for (const bin of order.slice(1)) {
                if (smooth[bin] < smooth[primaryBin] * 0.12) break;
                if (hueDistance(hueOf(bin), primary) >= 0.08) {
                    secondary = hueOf(bin);
                    break;
                }
            }
            // Monochromatic art: use a close analogous neighbour, not a clash.
            if (secondary === null) secondary = (primary + 0.06) % 1;

            const meanChroma = chroma[primaryBin] / Math.max(1e-6, weight[primaryBin]);
            const k = Math.max(0.55, Math.min(1.1, meanChroma / 0.14));
            const main = paletteFromHues(primary, secondary, k);
            main.alt = paletteFromHues(secondary, primary, k * 0.9);
            return main;
        } catch (error) {
            // Cross-origin art taints the canvas; fall back to curated palettes.
            return null;
        }
    }

    class MuvizRenderer {
        static isSupported() {
            try {
                const c = document.createElement('canvas');
                return !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
            } catch (_) {
                return false;
            }
        }

        constructor(canvas, analyzer, options = {}) {
            this.canvas = canvas;
            this.analyzer = analyzer;
            this.options = Object.assign({
                autoCycle: true,
                cycleSeconds: 40,
                transitionSeconds: 2.8,
                quality: 'auto',
                bloom: 1,
                postFx: true,
            }, options);

            this.scenes = LIB.scenes;
            this.isPlaying = () => false;
            this.onFrame = null;
            this.onSceneChange = null;

            this.running = false;
            this.raf = 0;
            this.lastTime = 0;
            this.time = 0;
            this.idleToggle = false;

            this.sceneIndex = 0;
            this.nextIndex = -1;
            this.transition = 0;
            this.sceneTime = 0;

            this.palette = LIB.palettes[0].colors.map(hex => toLinear(hexToRgb(hex)));
            this.paletteTarget = this.palette.map(c => c.slice());
            this.paletteFlat = new Float32Array(12);

            this.renderScale = 0.85;
            this.scaleCeiling = 1;
            this.frameAvg = 1 / 60;
            this.perfTimer = 0;
            this.upCooldown = 0;
            this.seed = Math.random() * 10;

            this.hasArt = false;
            this.artImage = null;
            this.contextLost = false;

            this._tick = this._tick.bind(this);
            this.ok = this._initGL();

            if (this.ok) {
                canvas.addEventListener('webglcontextlost', event => {
                    event.preventDefault();
                    this.contextLost = true;
                });
                canvas.addEventListener('webglcontextrestored', () => {
                    this.contextLost = false;
                    this.ok = this._initGL();
                    if (this.ok && this.artImage) this.setArt(this.artImage);
                });
            }
        }

        // ── GL setup ─────────────────────────────────

        _initGL() {
            const gl = this.canvas.getContext('webgl2', {
                alpha: false,
                antialias: false,
                depth: false,
                stencil: false,
                premultipliedAlpha: false,
                preserveDrawingBuffer: false,
                // 'default' lets laptops stay on the integrated GPU; adaptive
                // resolution keeps frame times in check.
                powerPreference: 'default',
            });
            if (!gl) return false;
            this.gl = gl;

            const floatExt = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
            this.hdr = !!floatExt;
            this.parallelExt = gl.getExtension('KHR_parallel_shader_compile');

            this.vao = gl.createVertexArray();
            this.vs = this._compile(gl.VERTEX_SHADER, VERT);

            this.post = {
                down: this._program(DOWN_FRAG),
                up: this._program(UP_FRAG),
                mix: this._program(MIX_FRAG),
                composite: this._program(COMPOSITE_FRAG),
            };
            this.programs = this.scenes.map(def => this._program(LIB.common + def.body + LIB.main));

            const an = this.analyzer;
            this.specTex = this._dataTexture(an.bandCount, 1, false);
            this.waveTex = this._dataTexture(an.waveSize, 1, false);
            this.histTex = this._dataTexture(an.bandCount, an.historyRows, true);

            this.artTex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, this.artTex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

            this.targetsKey = '';
            this.slots = [this._newSlot(this.sceneIndex), this._newSlot(-1)];
            this._resize(true);
            return true;
        }

        _compile(type, source) {
            const gl = this.gl;
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            return shader;
        }

        _program(fragSource) {
            const gl = this.gl;
            const fs = this._compile(gl.FRAGMENT_SHADER, fragSource);
            const program = gl.createProgram();
            gl.attachShader(program, this.vs);
            gl.attachShader(program, fs);
            gl.linkProgram(program);
            return { program, fs, state: 'pending', uniforms: new Map() };
        }

        _ready(entry) {
            if (!entry) return false;
            if (entry.state === 'ok') return true;
            if (entry.state === 'failed') return false;
            const gl = this.gl;
            if (this.parallelExt && !gl.getProgramParameter(entry.program, this.parallelExt.COMPLETION_STATUS_KHR)) {
                return false;
            }
            if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) {
                console.error('MuViz shader failed:', gl.getShaderInfoLog(entry.fs) || gl.getProgramInfoLog(entry.program));
                entry.state = 'failed';
                return false;
            }
            entry.state = 'ok';
            gl.useProgram(entry.program);
            const samplers = { uSpectrum: 0, uWave: 1, uHistory: 2, uPrev: 3, uArt: 4, uSrc: 0, uA: 0, uB: 1, uScene: 0, uBloom: 1 };
            Object.keys(samplers).forEach(name => {
                const loc = gl.getUniformLocation(entry.program, name);
                if (loc) gl.uniform1i(loc, samplers[name]);
            });
            return true;
        }

        _loc(entry, name) {
            if (!entry.uniforms.has(name)) {
                entry.uniforms.set(name, this.gl.getUniformLocation(entry.program, name));
            }
            return entry.uniforms.get(name);
        }

        _set(entry, values) {
            const gl = this.gl;
            Object.keys(values).forEach(name => {
                const loc = this._loc(entry, name);
                if (!loc) return;
                const v = values[name];
                if (typeof v === 'number') gl.uniform1f(loc, v);
                else if (v.length === 2) gl.uniform2fv(loc, v);
                else if (v.length === 3) gl.uniform3fv(loc, v);
                else gl.uniform3fv(loc, v);
            });
        }

        _dataTexture(width, height, repeatY) {
            const gl = this.gl;
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, width, height, 0, gl.RED, gl.FLOAT, new Float32Array(width * height));
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeatY ? gl.REPEAT : gl.CLAMP_TO_EDGE);
            return tex;
        }

        _target(width, height) {
            const gl = this.gl;
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            const make = (internal, type) => {
                gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, gl.RGBA, type, null);
            };
            if (this.hdr) make(gl.RGBA16F, gl.HALF_FLOAT);
            else make(gl.RGBA8, gl.UNSIGNED_BYTE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            const fb = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            if (this.hdr && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                this.hdr = false;
                gl.bindTexture(gl.TEXTURE_2D, tex);
                make(gl.RGBA8, gl.UNSIGNED_BYTE);
            }
            gl.clearColor(0, 0, 0, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            return { tex, fb, w: width, h: height };
        }

        _freeTarget(t) {
            if (!t) return;
            this.gl.deleteTexture(t.tex);
            this.gl.deleteFramebuffer(t.fb);
        }

        _newSlot(scene) {
            return { scene, targets: [], cur: 0 };
        }

        _clearSlot(slot) {
            const gl = this.gl;
            slot.targets.forEach(t => {
                gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
                gl.clearColor(0, 0, 0, 1);
                gl.clear(gl.COLOR_BUFFER_BIT);
            });
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        _maxScale() {
            const pixels = this.canvas.width * this.canvas.height;
            // Internal pixel budget (the canvas is upscaled). ~1.6 MP is plenty
            // for soft, glowing imagery and keeps GPU memory and heat low.
            const budget = this.options.quality === 'high' ? 2.8e6 : 1.6e6;
            return Math.max(0.4, Math.min(1, Math.sqrt(budget / Math.max(1, pixels))));
        }

        _resize(force) {
            const gl = this.gl;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const cssW = this.canvas.clientWidth || window.innerWidth;
            const cssH = this.canvas.clientHeight || window.innerHeight;
            const w = Math.max(2, Math.round(cssW * dpr));
            const h = Math.max(2, Math.round(cssH * dpr));
            if (this.canvas.width !== w || this.canvas.height !== h) {
                this.canvas.width = w;
                this.canvas.height = h;
            }

            if (this.options.quality === 'performance') {
                this.renderScale = Math.min(0.55, this._maxScale());
            } else if (this.options.quality === 'high') {
                this.renderScale = this._maxScale();
            } else {
                this.renderScale = Math.min(this.renderScale, this._maxScale(), this.scaleCeiling);
            }

            const iw = Math.max(2, Math.round(w * this.renderScale));
            const ih = Math.max(2, Math.round(h * this.renderScale));
            const key = iw + 'x' + ih + ':' + this.hdr;
            if (!force && key === this.targetsKey) return;
            this.targetsKey = key;

            this.slots.forEach(slot => {
                slot.targets.forEach(t => this._freeTarget(t));
                slot.targets = [this._target(iw, ih), this._target(iw, ih)];
                slot.cur = 0;
            });
            this._freeTarget(this.mixTarget);
            this.mixTarget = this._target(iw, ih);

            (this.bloom || []).forEach(t => this._freeTarget(t));
            this.bloom = [];
            let bw = iw;
            let bh = ih;
            for (let i = 0; i < BLOOM_LEVELS; i += 1) {
                bw = Math.max(2, bw >> 1);
                bh = Math.max(2, bh >> 1);
                this.bloom.push(this._target(bw, bh));
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        // ── Public API ───────────────────────────────

        start() {
            if (!this.ok || this.running) return;
            this.running = true;
            this.lastTime = performance.now();
            this.raf = requestAnimationFrame(this._tick);
        }

        stop() {
            this.running = false;
            cancelAnimationFrame(this.raf);
        }

        setOptions(options) {
            const qualityChanged = options.quality && options.quality !== this.options.quality;
            Object.assign(this.options, options);
            if (qualityChanged && this.ok) {
                this.scaleCeiling = 1;
                this.renderScale = this.options.quality === 'auto' ? 0.85 : this.renderScale;
                this._resize(true);
            }
        }

        get sceneCount() { return this.scenes.length; }
        get activeScene() { return this.nextIndex >= 0 ? this.nextIndex : this.sceneIndex; }

        setScene(index, immediate = false) {
            if (!this.ok) return;
            this.warmup = Math.max(this.warmup || 0, 0.8);
            const n = this.scenes.length;
            let target = ((index % n) + n) % n;
            // Skip scenes whose shader failed to compile on this GPU.
            for (let tries = 0; tries < n && !this.isSceneUsable(target); tries += 1) {
                target = (target + 1) % n;
            }
            if (target === this.activeScene && this.nextIndex < 0) return;

            this.sceneTime = 0;
            if (immediate) {
                this.sceneIndex = target;
                this.nextIndex = -1;
                this.slots[0].scene = target;
                this._clearSlot(this.slots[0]);
            } else {
                if (this.nextIndex >= 0) {
                    // Already transitioning: finish the current crossfade target first.
                    this._finishTransition();
                }
                this.nextIndex = target;
                this.transition = 0;
                this.slots[1].scene = target;
                this._clearSlot(this.slots[1]);
            }
            if (this.onSceneChange) this.onSceneChange(target, this.scenes[target]);
        }

        nextScene() {
            this.setScene(this.activeScene + 1);
        }

        prevScene() {
            this.setScene(this.activeScene - 1);
        }

        isSceneUsable(index) {
            const entry = this.programs && this.programs[index];
            return !!entry && entry.state !== 'failed';
        }

        // Shuffle-bag: every usable scene plays once before any repeats, and
        // a new round never starts with the scene that just ended.
        randomScene() {
            this.sceneBag = (this.sceneBag || []).filter(i => i !== this.activeScene && this.isSceneUsable(i));
            if (!this.sceneBag.length) {
                const all = [];
                for (let i = 0; i < this.scenes.length; i += 1) {
                    if (i !== this.activeScene && this.isSceneUsable(i)) all.push(i);
                }
                for (let i = all.length - 1; i > 0; i -= 1) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [all[i], all[j]] = [all[j], all[i]];
                }
                this.sceneBag = all;
            }
            if (!this.sceneBag.length) return;
            this.setScene(this.sceneBag.shift());
        }

        setPalette(colors, immediate = false) {
            if (!colors || colors.length < 4) return;
            const linear = colors.map(c => toLinear(typeof c === 'string' ? hexToRgb(c) : c));
            this.paletteTarget = linear;
            if (immediate) this.palette = linear.map(c => c.slice());
        }

        setArt(image) {
            if (!this.ok || !image) return;
            const gl = this.gl;
            this.artImage = image;
            try {
                gl.bindTexture(gl.TEXTURE_2D, this.artTex);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                gl.generateMipmap(gl.TEXTURE_2D);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                this.hasArt = true;
            } catch (error) {
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                console.warn('Album art could not be used as a texture:', error);
                this.hasArt = false;
            }
        }

        // ── Frame loop ───────────────────────────────

        _tick(now) {
            if (!this.running) return;
            this.raf = requestAnimationFrame(this._tick);
            if (this.contextLost || !this.ok) return;

            // Cap the frame rate: ~60 fps while playing (no point burning a
            // 144 Hz panel's worth of GPU time), ~30 fps for the paused ambience.
            const playing = this.isPlaying();
            const minGap = playing ? 1000 / 75 : 1000 / 34;
            if (now - this.lastTime < minGap) return;

            const rawDt = (now - this.lastTime) / 1000;
            this.lastTime = now;
            const dt = Math.min(Math.max(rawDt, 0.001), 0.1);
            this.time += dt;

            this.warmup = Math.max(0, (this.warmup === undefined ? 2.5 : this.warmup) - dt);
            if (playing && rawDt < 0.25 && this.warmup <= 0) this._adaptQuality(rawDt);
            this._resize(false);
            this._prewarm();

            const f = this.analyzer.update(dt, playing);
            this._uploadAudio();
            this._updatePalette(dt);
            this._updateCycle(dt, f, playing);
            this._render(dt, f);

            if (this.onFrame) this.onFrame(f);
        }

        // Finish compiling the other scenes in the background so switches never hitch.
        _prewarm() {
            this.prewarmTick = (this.prewarmTick || 0) + 1;
            if (!this.parallelExt && this.prewarmTick % 20 !== 0) return;
            const entry = this.programs.find(p => p.state === 'pending');
            if (!entry) return;
            if (this.parallelExt || this.time > 1.5) this._ready(entry);
        }

        _adaptQuality(dt) {
            if (this.options.quality !== 'auto') return;
            // Clamp single hitches (GC, tab switches) so they don't tank quality.
            this.frameAvg = this.frameAvg * 0.93 + Math.min(dt, 0.045) * 0.07;
            this.perfTimer += dt;
            this.upCooldown = Math.max(0, this.upCooldown - dt);
            if (this.perfTimer < 1.2) return;
            this.perfTimer = 0;

            const max = Math.min(this._maxScale(), this.scaleCeiling);
            if (this.frameAvg > 1 / 44 && this.renderScale > 0.42) {
                this.scaleCeiling = Math.max(0.45, this.renderScale * 0.97);
                this.renderScale = Math.max(0.4, this.renderScale * 0.84);
                this.upCooldown = 6;
            } else if (this.frameAvg < 1 / 56 && this.upCooldown <= 0 && this.renderScale < max) {
                this.renderScale = Math.min(max, this.renderScale + 0.05);
                this.upCooldown = 2.5;
            }
            // Let the ceiling recover slowly in case the slowdown was temporary.
            this.scaleCeiling = Math.min(1, this.scaleCeiling + 0.004);
        }

        _uploadAudio() {
            const gl = this.gl;
            const an = this.analyzer;
            gl.bindTexture(gl.TEXTURE_2D, this.specTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, an.bandCount, 1, gl.RED, gl.FLOAT, an.spectrum);
            gl.bindTexture(gl.TEXTURE_2D, this.waveTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, an.waveSize, 1, gl.RED, gl.FLOAT, an.wave);
            gl.bindTexture(gl.TEXTURE_2D, this.histTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, an.historyHead, an.bandCount, 1, gl.RED, gl.FLOAT, an.latestHistoryRow());
        }

        _updatePalette(dt) {
            const k = 1 - Math.exp(-dt * 1.6);
            for (let i = 0; i < 4; i += 1) {
                for (let c = 0; c < 3; c += 1) {
                    const cur = this.palette[i][c];
                    const next = cur + (this.paletteTarget[i][c] - cur) * k;
                    this.palette[i][c] = next;
                    this.paletteFlat[i * 3 + c] = next;
                }
            }
        }

        _updateCycle(dt, f, playing) {
            if (!playing) return;
            this.sceneTime += dt;
            // Compare event counters, not one-frame flags: the frame cap skips
            // frames, and a drop that lands on a skipped frame must not be lost.
            // Counters update every frame so events never go stale.
            const drops = f.dropCount || 0;
            const beats = f.beatCount || 0;
            const dropped = this._seenDrops !== undefined && drops > this._seenDrops;
            const lastBeats = this._seenBeats === undefined ? beats : this._seenBeats;
            this._seenDrops = drops;
            this._seenBeats = beats;
            if (!this.options.autoCycle || this.nextIndex >= 0) return;
            const due = this.options.cycleSeconds;
            // Change scenes with the music: on a drop (after a short minimum),
            // otherwise on a 16-beat phrase boundary once the time is up.
            const dropCut = dropped && this.sceneTime > Math.min(12, due * 0.4);
            const crossedPhrase = Math.floor(beats / 16) > Math.floor(lastBeats / 16);
            const phraseCut = this.sceneTime > due && beats > lastBeats
                && (f.bpm === 0 || crossedPhrase);
            if (dropCut || phraseCut || this.sceneTime > due + 16) {
                this.randomScene();
            }
        }

        _finishTransition() {
            const done = this.slots[1];
            this.slots[1] = this.slots[0];
            this.slots[0] = done;
            this.sceneIndex = this.nextIndex;
            this.nextIndex = -1;
            this.transition = 0;
        }

        _bindAudioTextures(prevTex) {
            const gl = this.gl;
            const bind = (unit, tex) => {
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, tex);
            };
            bind(0, this.specTex);
            bind(1, this.waveTex);
            bind(2, this.histTex);
            bind(3, prevTex);
            bind(4, this.artTex);
        }

        _renderSlot(slot, dt, f) {
            const gl = this.gl;
            const entry = this.programs[slot.scene];
            const src = slot.targets[slot.cur];
            const dst = slot.targets[1 - slot.cur];
            if (!this._ready(entry)) return null;

            gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
            gl.viewport(0, 0, dst.w, dst.h);
            gl.useProgram(entry.program);
            this._bindAudioTextures(src.tex);
            this._set(entry, {
                uRes: [dst.w, dst.h],
                uTime: this.time,
                uDt: dt,
                uFlow: f.flow,
                uBass: f.bass,
                uMid: f.mid,
                uTreble: f.treble,
                uEnergy: f.energy,
                uKick: f.kick,
                uBeat: f.beat,
                uBeatAge: Math.min(f.beatAge, 10),
                uCentroid: f.centroid,
                uHat: f.hat,
                uIntensity: f.intensity,
                uDrop: f.drop,
                uPhase: f.phase,
                uSeed: this.seed,
                uHasArt: this.hasArt ? 1 : 0,
                uHistoryHead: this.analyzer.historyHead,
            });
            gl.uniform3fv(this._loc(entry, 'uPal'), this.paletteFlat);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            slot.cur = 1 - slot.cur;
            return dst;
        }

        _render(dt, f) {
            const gl = this.gl;
            gl.bindVertexArray(this.vao);
            gl.disable(gl.BLEND);

            let output = this._renderSlot(this.slots[0], dt, f);
            if (!output && this.nextIndex < 0 && !this.isSceneUsable(this.slots[0].scene)) {
                this.setScene(this.slots[0].scene + 1, true);
            }

            if (this.nextIndex >= 0) {
                const incoming = this._renderSlot(this.slots[1], dt, f);
                if (incoming && this._ready(this.post.mix)) {
                    this.transition = Math.min(1, this.transition + dt / this.options.transitionSeconds);
                    const t = this.transition;
                    const eased = t * t * (3 - 2 * t);
                    if (output) {
                        const mixEntry = this.post.mix;
                        gl.bindFramebuffer(gl.FRAMEBUFFER, this.mixTarget.fb);
                        gl.viewport(0, 0, this.mixTarget.w, this.mixTarget.h);
                        gl.useProgram(mixEntry.program);
                        gl.activeTexture(gl.TEXTURE0);
                        gl.bindTexture(gl.TEXTURE_2D, output.tex);
                        gl.activeTexture(gl.TEXTURE1);
                        gl.bindTexture(gl.TEXTURE_2D, incoming.tex);
                        this._set(mixEntry, {
                            uT: eased,
                            uRes: [this.mixTarget.w, this.mixTarget.h],
                        });
                        gl.drawArrays(gl.TRIANGLES, 0, 3);
                        output = this.mixTarget;
                    } else {
                        output = incoming;
                    }
                    if (this.transition >= 1) this._finishTransition();
                }
            }

            if (!output) {
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.viewport(0, 0, this.canvas.width, this.canvas.height);
                gl.clearColor(0, 0, 0, 1);
                gl.clear(gl.COLOR_BUFFER_BIT);
                return;
            }

            const bloomTex = this._renderBloom(output);
            this._composite(output, bloomTex, f);
        }

        _renderBloom(source) {
            const gl = this.gl;
            const down = this.post.down;
            const up = this.post.up;
            if (!this._ready(down) || !this._ready(up) || this.options.bloom <= 0) return null;

            gl.useProgram(down.program);
            let src = source;
            for (let i = 0; i < this.bloom.length; i += 1) {
                const dst = this.bloom[i];
                gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
                gl.viewport(0, 0, dst.w, dst.h);
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, src.tex);
                this._set(down, {
                    uTexel: [1 / src.w, 1 / src.h],
                    uPrefilter: i === 0 ? 1 : 0,
                });
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                src = dst;
            }

            gl.useProgram(up.program);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            for (let i = this.bloom.length - 1; i > 0; i -= 1) {
                const from = this.bloom[i];
                const to = this.bloom[i - 1];
                gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
                gl.viewport(0, 0, to.w, to.h);
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, from.tex);
                // Wider mips contribute a little less so the glow stays tight
                // near light sources instead of washing the frame in haze.
                this._set(up, { uTexel: [1 / from.w, 1 / from.h], uWeight: 0.72 });
                gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
            gl.disable(gl.BLEND);
            return this.bloom[0].tex;
        }

        _composite(output, bloomTex, f) {
            const gl = this.gl;
            const comp = this.post.composite;
            if (!this._ready(comp)) return;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, this.canvas.width, this.canvas.height);
            gl.useProgram(comp.program);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, output.tex);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, bloomTex || this.bloom[this.bloom.length - 1].tex);
            const fx = this.options.postFx ? 1 : 0;
            const base = this.palette[0];
            this._set(comp, {
                // Lerp-style bloom mix; around 0.04-0.08 reads as lens glow,
                // above ~0.1 it turns into haze.
                uBloomStr: bloomTex ? Math.min(0.2, 0.055 * this.options.bloom) : 0,
                uTime: this.time,
                uGrain: fx * 0.04,
                uAberration: fx,
                uExposure: 1.0,
                uVignette: 0.3,
                uRes: [this.canvas.width, this.canvas.height],
                uShadowTint: [base[0], base[1], base[2]],
            });
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
    }

    MuvizRenderer.paletteFromImage = paletteFromImage;
    window.MuvizRenderer = MuvizRenderer;
})();
