import { isCalm } from './look'
/** The light show behind everything. */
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

/** Runs a full-canvas shader at half size and 30 fps. `colors` and `scene` default to the hall lights. */
function run(canvas: HTMLCanvasElement, frag: string, colors: () => [number[], number[]], scene = 0, lead = false): () => void {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' })
  if (!gl) return () => {}
  const program = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'], [gl.FRAGMENT_SHADER, frag]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return () => {} }
    gl.attachShader(program, s)
  }
  gl.linkProgram(program); gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const u = Object.fromEntries(['r', 't', 'e', 'a', 'b', 'k'].map(k => [k, gl.getUniformLocation(program, k)]))
  let raf = 0, last = -99, flow = 20
  const frame = (ms: number) => {
    raf = requestAnimationFrame(frame)
    // Looked up every time: it can be switched while this runs.
    const calm = isCalm()
    if (ms - last < (calm ? 1000 : 32)) return
    const dt = Math.min(0.1, (ms - last) / 1000)
    last = ms
    const w = Math.max(2, canvas.clientWidth >> 1), h = Math.max(2, canvas.clientHeight >> 1)
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h) }
    if (lead) {
      for (let i = 0; i < 3; i++) { now.a[i] += (target.a[i] - now.a[i]) * 0.06; now.b[i] += (target.b[i] - now.b[i]) * 0.06 }
      now.e += (target.e - now.e) * 0.12
    }
    // Loud singing makes a scene run faster, never jump.
    if (!calm) flow += dt * (lead ? 1 : 0.55 + now.e)
    const [a, b] = colors()
    gl.uniform2f(u.r, w, h); gl.uniform1f(u.t, flow); gl.uniform1f(u.e, now.e); gl.uniform1f(u.k, scene)
    gl.uniform3fv(u.a, a); gl.uniform3fv(u.b, b)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  raf = requestAnimationFrame(frame)
  return () => { cancelAnimationFrame(raf); if (!lead) gl.getExtension('WEBGL_lose_context')?.loseContext() }
}

export const startBackdrop = (canvas: HTMLCanvasElement) => run(canvas, FRAG, () => [now.a, now.b], 0, true)

export const SCENES = ['Noorderlicht', 'Tunnel', 'Zonsondergang', 'Discobal', 'Inkt']

const SCENE = `precision highp float;
uniform vec2 r; uniform float t, e, k; uniform vec3 a, b;
float h(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return .5*n(p) + .25*n(p*2.03) + .125*n(p*4.1) + .0625*n(p*8.3); }
vec3 aurora(vec2 p){ vec3 c = mix(vec3(.01,.02,.07), vec3(.03,.05,.14), p.y+.5);
  vec2 sp = (p+2.)*26., si = floor(sp); float sr = h(si);
  c += step(.9, sr) * smoothstep(.11, .02, length(fract(sp) - .2 - .6*vec2(h(si+7.), h(si+13.)))) * (.5 + .4*sin(t*2. + sr*90.));
  for (int i = 0; i < 4; i++){ float f = float(i);
    float y = p.y - .02 - f*.07 + .22*(n(vec2(p.x*1.3 + f*3.1, t*.12 + f)) - .5) + .05*sin(p.x*5. + t*.5 + f);
    float folds = .55 + .45*n(vec2(p.x*9. + f*7., t*.35));
    c += mix(a, b, f/3.) * folds * (y > 0. ? exp(-y*5.5) : exp(y*42.)) * (.42 + .4*e); }
  float hill = -.36 + .09*n(vec2(p.x*2.2, 3.)) + .03*n(vec2(p.x*9., 1.));
  return mix(vec3(.006,.01,.03), c, smoothstep(hill-.004, hill+.004, p.y)); }
vec3 tunnel(vec2 p){ p += .12*vec2(sin(t*.4), cos(t*.33)); float d = length(p), g = atan(p.y, p.x);
  float z = .35/(d+.04) + t*.9, s = g*3.8197 + sin(z*.35)*1.6;
  float ring = smoothstep(.34,.5,abs(fract(z)-.5)), rib = smoothstep(.36,.5,abs(fract(s)-.5));
  float lit = step(.62, h(vec2(floor(z), mod(floor(s), 24.))));
  vec3 c = mix(a, b, .5+.5*sin(z*.6 + g)) * (ring*.55 + rib*.35 + lit*(.28+.5*e));
  return c * smoothstep(.0,.55,d) * 1.25 + mix(a,b,.5)*exp(-d*9.)*(.5+.7*e); }
vec3 sunset(vec2 p){ float hz = -.1; vec3 sky = mix(mix(a, vec3(1.,.8,.5), .35), b*.28, smoothstep(hz, .5, p.y));
  float cl = fbm(vec2(p.x*1.6 + t*.03, p.y*6.)); sky += a*.35*smoothstep(.42,.75,cl)*smoothstep(.5,.0,p.y);
  float sun = length(p - vec2(.0,.07)); sky = mix(sky, vec3(1.,.93,.72), smoothstep(.17,.165,sun)); sky += a*exp(-sun*4.)*(.35+.4*e);
  float q = hz - p.y; if (q < 0.) { float m = hz + .05*n(vec2(p.x*3.+4.,1.)) + .02*n(vec2(p.x*11.,2.)); return mix(a*.13 + b*.05, sky, smoothstep(m-.003, m+.003, p.y)); }
  float dz = .06/(q+.012); float w = n(vec2(p.x*dz*9., dz*7. - t*1.4)) * n(vec2(p.x*dz*17., dz*13. - t*2.));
  vec3 c = mix(a*.55, b*.10, smoothstep(.0,.38,q));
  float path = exp(-p.x*p.x/(.012+q*.09)); return c + vec3(1.,.82,.55)*path*smoothstep(.16,.42,w)*(.8+.6*e) + b*.25*smoothstep(.35,.6,w); }
vec3 disco(vec2 p){ vec3 c = mix(vec3(.02,.02,.06), mix(a,b,.5)*.12, .5+p.y); vec2 o = p - vec2(0.,.2); float d = length(o), R = .17;
  for (int j = 0; j < 2; j++){ float f = float(j); float g = atan(o.y,o.x) + (f*2.-1.)*t*.16, l = log(d+.02)*3. - f*.5;
    vec2 q = vec2(g*3.5014, l*1.6), id = vec2(mod(floor(q.x), 22.), floor(q.y)), w = fract(q)-.5; float on = h(id + f*17.);
    c += mix(a,b,step(.5,h(id+3.1))) * smoothstep(.34,.12,length(w*vec2(1.,1.2))) * step(.45,on) * (.3+.55*e) * (.6+.4*sin(t*2.+on*40.)) * smoothstep(R,.5,d); }
  c += step(abs(o.x),.003)*step(R,o.y)*.35;
  if (d < R){ float z = sqrt(R*R-d*d); float la = asin(o.y/R)*9., lo = atan(o.x,z)*9. + t*.9; vec2 id = floor(vec2(lo,la)), w = abs(fract(vec2(lo,la))-.5);
    float s = h(id); float spark = pow(.5+.5*sin(t*1.7+s*60.), 8.);
    c = (mix(a,b,s)*.5 + .18 + spark*(.8+.5*e)) * (.35+.65*z/R) * smoothstep(.5,.42,max(w.x,w.y)); }
  return c; }
vec3 ink(vec2 p){ vec2 q = vec2(fbm(p*2.+t*.07), fbm(p*2.+vec2(5.2,1.3)-t*.06)); vec2 s = vec2(fbm(p*2.+3.5*q+vec2(1.7,9.2)+t*.09), fbm(p*2.+3.5*q+vec2(8.3,2.8)));
  float f = fbm(p*2.+3.5*s); vec3 c = mix(vec3(.02,.02,.08), a, smoothstep(.25,.75,f)); c = mix(c, b, smoothstep(.35,.8,s.x)); 
  return c*(.45+1.1*f*f*2.)*(.8+.5*e) + vec3(1.)*smoothstep(.62,.8,f)*.3; }
void main(){ vec2 p = (gl_FragCoord.xy - .5*r)/r.y; vec3 c = k<.5 ? aurora(p) : k<1.5 ? tunnel(p) : k<2.5 ? sunset(p) : k<3.5 ? disco(p) : ink(p);
  c *= 1. - .35*dot(p,p); c += (h(gl_FragCoord.xy*.013 + fract(t)) - .5)*.015; gl_FragColor = vec4(c, 1.); }`

export const startScene = (canvas: HTMLCanvasElement, scene: number, a: string, b: string) => {
  const colors: [number[], number[]] = [rgb(a), rgb(b)]
  return run(canvas, SCENE, () => colors, scene)
}
