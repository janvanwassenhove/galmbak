/** The light show behind everything: one small shader, drawn at half size and 30 fps. */
const FRAG = `precision mediump float;
uniform vec2 r; uniform float t, e; uniform vec3 a, b;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
// A lamp above the picture at x, swinging; brightest along its axis, fading downwards.
float beam(vec2 p, float x, float swing, float width){
  vec2 d = p - vec2(x, 1.15); float ang = atan(d.x, -d.y) - swing;
  return exp(-ang*ang/(width*width)) * smoothstep(1.9, .0, length(d)); }
void main(){
  vec2 uv = gl_FragCoord.xy / r, p = vec2((uv.x-.5) * r.x/r.y, uv.y);
  float w = r.x/r.y*.5;
  vec3 c = mix(vec3(.018,.022,.062), vec3(.045,.04,.12), uv.y);
  float haze = .55 + .6*n(p*2.6 + vec2(t*.06, -t*.03)) * n(p*5.1 - vec2(t*.05, 0.));
  float g = .30 + .55*e;
  c += a * beam(p, -w*.75, .42 + .20*sin(t*.31), .10) * haze * g;
  c += b * beam(p,  w*.75, -.42 + .20*sin(t*.27+1.), .10) * haze * g;
  c += mix(a,b,.35) * beam(p, -w*.28, .10 + .30*sin(t*.22+2.), .075) * haze * g * .8;
  c += mix(a,b,.65) * beam(p,  w*.28, -.10 + .30*sin(t*.25+4.), .075) * haze * g * .8;
  c += (a*smoothstep(.7,-.4,uv.x) + b*smoothstep(.3,1.4,uv.x)) * smoothstep(.45,.0,uv.y) * (.10+.16*e);
  // Out-of-focus lamps drifting upwards.
  for (int i = 0; i < 9; i++) { float k = float(i), s = .025 + .05*h(vec2(k,3.));
    vec2 q = vec2((h(vec2(k,1.))-.5)*2.*w + .06*sin(t*.2+k), fract(h(vec2(k,2.)) + t*(.008+.01*h(vec2(k,4.)))));
    float d = length(p-q); c += mix(a,b,h(vec2(k,5.))) * smoothstep(s, s*.82, d) * (.035+.05*e); }
  c *= 1. - .45*length(uv-.5); c += (h(gl_FragCoord.xy + fract(t)) - .5) * .014;
  gl_FragColor = vec4(c, 1.); }`

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
const target = { a: rgb('#ff5d3b'), b: rgb('#3fd0ff'), e: 0.25 }
const now = { a: [...target.a], b: [...target.b], e: 0.25 }

/** Where the lights should go. They glide there by themselves. */
export function setMood(a: string, b: string, energy: number) { target.a = rgb(a); target.b = rgb(b); target.e = energy }
export const setEnergy = (e: number) => { target.e = e }
export const HOUSE: [string, string, number] = ['#ff5d3b', '#3fd0ff', 0.25]

export function startBackdrop(canvas: HTMLCanvasElement): () => void {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' })
  if (!gl) return () => {}
  const program = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return () => {} }
    gl.attachShader(program, s)
  }
  gl.linkProgram(program); gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0)
  const u = Object.fromEntries(['r', 't', 'e', 'a', 'b'].map(k => [k, gl.getUniformLocation(program, k)]))
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  let raf = 0, last = -99
  const frame = (ms: number) => {
    raf = requestAnimationFrame(frame)
    if (ms - last < (calm ? 1000 : 32)) return
    last = ms
    const w = Math.max(2, innerWidth >> 1), h = Math.max(2, innerHeight >> 1)
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h) }
    for (let i = 0; i < 3; i++) { now.a[i] += (target.a[i] - now.a[i]) * 0.06; now.b[i] += (target.b[i] - now.b[i]) * 0.06 }
    now.e += (target.e - now.e) * 0.12
    gl.uniform2f(u.r, w, h); gl.uniform1f(u.t, calm ? 8 : ms / 1000); gl.uniform1f(u.e, now.e)
    gl.uniform3fv(u.a, now.a); gl.uniform3fv(u.b, now.b)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  raf = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(raf)
}
