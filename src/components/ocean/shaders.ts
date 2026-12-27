/**
 * GLSL for the water and the jellyfish. The bell is a dome whose surface carries a world map:
 * latitude runs from the crown to the rim, longitude runs around it.
 * `bell()` is mirrored in Ocean.tsx (bellPoint) to place the country label; change both together.
 */
const HEAD = `#version 300 es
precision highp float;`;

const BODY = `
uniform vec2 u_res;      // canvas size, px
uniform vec2 u_pos;      // bell centre, px from the bottom left
uniform float u_r;       // bell radius, px
uniform float u_t;       // seconds
uniform float u_pulse;   // 0 relaxed .. 1 contracted
uniform float u_rot;     // turn of the bell
uniform float u_lag;     // the turn as the tentacle tips feel it
uniform float u_tilt;    // crown towards the viewer
uniform vec2 u_drift;    // where the tentacle tips trail, in bell radii
uniform float u_calm;    // 1 drifting .. 0 streamlined
const float TH_MAX = 2.05;
vec3 bell(float th, float ph){
  float k = th/TH_MAX;
  float skirt = smoothstep(.4,1.,k);
  float r = sin(th)*(1.-.05*u_pulse);
  r *= 1.-.2*u_pulse*skirt;
  r += skirt*skirt*.022*sin(ph*16.);
  float y = cos(th)*.84 + .1*u_pulse*(1.-k) - skirt*skirt*.02*cos(ph*16.);
  return vec3(r*sin(ph), y, r*cos(ph));
}
vec3 tip(vec3 p){
  float c=cos(u_tilt), s=sin(u_tilt);
  p = vec3(p.x, p.y*c-p.z*s, p.y*s+p.z*c);
  float a=-u_drift.x*.22; float ca=cos(a), sa=sin(a);
  return vec3(p.x*ca-p.y*sa, p.x*sa+p.y*ca, p.z);
}
vec2 px(vec3 p){ return u_pos + p.xy*u_r/(1.-p.z*.16); }
vec4 clip(vec2 q){ return vec4(q/u_res*2.-1., 0., 1.); }
float hash(float n){ return fract(sin(n*127.1)*43758.5453); }

// A strand: ids 0-21 hang from the rim, one per supported country; 22-26 are the oral arms
vec3 strand(float id, float s){
  bool arm = id > 21.5;
  float base = arm ? (id-22.)/5.*6.2832 : id/22.*6.2832;
  float ph = base + mix(u_rot, u_lag, s);
  vec3 root = arm ? vec3(.2*sin(ph), .05, .2*cos(ph)) : bell(TH_MAX*.985, ph);
  vec3 p = tip(root);
  float len = arm ? 1.75+.35*hash(id) : 2.1+1.5*hash(id+3.);
  float pull = arm ? 1.+.6*s : mix(1., .52, smoothstep(0.,.6,s));
  float amp = (.02+.2*s)*mix(.3,1.,u_calm)*(arm?.8:1.);
  float w = u_t*1.15 - s*4.6;
  p.xz = p.xz*pull + amp*vec2(sin(w+id*1.7), cos(w*.8+id*2.3));
  p.y -= s*len*(1.-.05*u_pulse) ;
  p.xy += u_drift*s*s*1.2;
  return p;
}`;

export const WATER_VS = `${HEAD}
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;

/** Daylight from above, falling off with depth. u_depth moves the whole view down as the page scrolls. */
export const WATER_FS = `${HEAD}
uniform vec2 u_res; uniform float u_t; uniform float u_depth;
out vec4 o;
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(fract(sin(i*91.7)*4375.5), fract(sin((i+1.)*91.7)*4375.5), f); }
void main(){
  vec2 uv = gl_FragCoord.xy/u_res;
  float down = (1.-uv.y)*.62 + u_depth;
  vec3 lit=vec3(.150,.310,.960), mid=vec3(.075,.170,.800), low=vec3(.035,.070,.440), deep=vec3(.020,.032,.215);
  vec3 c = mix(lit, mid, smoothstep(0.,.42,down));
  c = mix(c, low, smoothstep(.35,.95,down));
  c = mix(c, deep, smoothstep(.9,1.6,down));
  // Shafts of light fanning out from above the right-hand side
  vec2 src = vec2(.72*u_res.x/u_res.y, 1.45);
  vec2 d = vec2(uv.x*u_res.x/u_res.y, uv.y)-src;
  float a = atan(d.x, -d.y);
  float shaft = n1(a*9.+u_t*.05)*n1(a*23.-u_t*.08+7.);
  c += vec3(.16,.26,.5)*shaft*smoothstep(1.05,.05,down)*.6;
  c += (fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5)/255.*1.5;
  o = vec4(c,1.);
}`;

export const SKIN_VS = `${HEAD}${BODY}
layout(location=0) in vec2 a_uv;   // crown-to-rim, around
uniform float u_scale;
out vec3 v_n; out float v_k; out float v_ph;
vec3 at(float th, float ph){ return tip(bell(th,ph)*u_scale + vec3(0.,(1.-u_scale)*.25,0.)); }
void main(){
  float th=max(a_uv.x*TH_MAX,.002), lon=a_uv.y*6.28318, ph=lon+u_rot;
  vec3 p=at(th,ph);
  v_n=normalize(cross(at(th+.01,ph)-p, at(th,ph+.01)-p));
  v_k=a_uv.x; v_ph=lon;
  gl_Position=clip(px(p));
}`;

export const SKIN_FS = `${HEAD}
in vec3 v_n; in float v_k; in float v_ph;
uniform float u_scale; uniform float u_dim; uniform float u_t;
out vec4 o;
void main(){
  float f = 1.-abs(normalize(v_n).z);
  float rim = smoothstep(.93,1.,v_k);
  if(u_scale < .9){ // the warm body inside the glass
    float a=(.1+.34*pow(f,1.6))*smoothstep(1.,.55,v_k);
    vec3 c=mix(vec3(1.,.46,.70), vec3(1.,.80,.66), 1.-v_k);
    o=vec4(c*a, a*.8)*u_dim; return;
  }
  float canal = pow(abs(cos(v_ph*8.)),60.)*smoothstep(.25,1.,v_k)*.16;
  float a = .13 + .62*pow(f,2.4) + canal + rim*.32;
  vec3 c = mix(vec3(1.,.47,.75), vec3(1.,.90,.96), pow(f,2.4)+rim*.4);
  o = vec4(c*a, a*.78)*u_dim;
}`;

export const MAP_VS = `${HEAD}${BODY}
layout(location=0) in vec3 a_p;    // lat, lon (radians), country index (-1 plain land)
uniform float u_active; uniform float u_dpr; uniform float u_flash;
out vec4 v_c;
void main(){
  float th=(1.5708-a_p.x)*.805, ph=a_p.y+u_rot;
  vec3 p=tip(bell(th,ph));
  float front=smoothstep(-.12,.35,p.z);
  bool on=abs(a_p.z-u_active)<.5, ours=a_p.z>-.5;
  float edge=smoothstep(2.05,1.8,th);
  vec3 c = on ? vec3(1.,.90,.42) : ours ? vec3(1.,.96,.98) : vec3(1.,.72,.87);
  float a = on ? 1. : ours ? 1. : .72;
  a *= mix(.1,1.,front)*edge;
  v_c=vec4(c,a);
  gl_Position=clip(px(p));
  gl_PointSize=max(u_r*(on?.0190+.012*u_flash:ours?.0138:.0112), 1.15*u_dpr);
}`;

export const DOT_FS = `${HEAD}
in vec4 v_c; uniform float u_dim; out vec4 o;
void main(){
  float d=length(gl_PointCoord-.5)*2.;
  float a=smoothstep(1.,.62,d)*v_c.a*u_dim;
  o=vec4(v_c.rgb*a,a);
}`;

export const STRAND_VS = `${HEAD}${BODY}
layout(location=0) in vec3 a_s;    // strand, along, side
uniform float u_dpr;
out float v_s; out float v_arm; out float v_side;
void main(){
  float id=a_s.x, s=a_s.y; bool arm=id>21.5;
  vec2 q=px(strand(id,s)), q2=px(strand(id,s+.012));
  vec2 t=normalize(q2-q+vec2(0.,-1e-4)), n=vec2(-t.y,t.x);
  float w = arm ? u_r*(.055+.03*sin(s*34.+id*2.-u_t*1.6))*sin(3.1416*min(s*1.02+.06,1.)) : max(u_r*.0042*(1.-.6*s), .55*u_dpr);
  v_s=s; v_arm=arm?1.:0.; v_side=a_s.z;
  gl_Position=clip(q+n*w*a_s.z);
}`;

export const STRAND_FS = `${HEAD}
in float v_s; in float v_arm; in float v_side; uniform float u_dim; out vec4 o;
void main(){
  float a; vec3 c;
  if(v_arm>.5){ a=(.12+.34*pow(abs(v_side),3.))*(1.-smoothstep(.35,1.,v_s)); c=mix(vec3(1.,.50,.74),vec3(1.,.86,.90),abs(v_side)); }
  else { a=.5*(1.-smoothstep(.3,1.,v_s)); c=vec3(1.,.74,.88); }
  o=vec4(c*a,a*.55)*u_dim;
}`;

/** Trades: beads climbing the strands. Green ones made money, orange ones lost it. */
export const BEAD_VS = `${HEAD}${BODY}
layout(location=0) in vec3 a_b;    // strand, offset, seed
uniform float u_flow; uniform float u_dpr; uniform float u_rush;
out vec4 v_c;
void main(){
  float s=fract(a_b.y-u_flow*(.7+.6*a_b.z));
  vec3 p=strand(a_b.x,s);
  float kind=hash(a_b.z*91.+a_b.x);
  vec3 c = kind<.42 ? vec3(.50,1.,.80) : kind<.70 ? vec3(1.,.56,.36) : vec3(1.,.95,.98);
  float a=smoothstep(0.,.05,s)*(1.-smoothstep(.72,1.,s))*(.65+.35*u_rush);
  v_c=vec4(c,a);
  gl_Position=clip(px(p));
  gl_PointSize=max(u_r*mix(.012,.034,a_b.z*a_b.z), 1.8*u_dpr);
}`;

/** Specks in the water; they give the scroll something to move past. */
export const SPECK_VS = `${HEAD}
layout(location=0) in vec3 a_q;
uniform vec2 u_res; uniform float u_t; uniform float u_scroll; uniform float u_dpr;
out vec4 v_c;
void main(){
  float z=.25+.75*a_q.z;
  float y=fract(a_q.y + u_t*.006*z + u_scroll*z);
  float x=a_q.x + .008*sin(u_t*.3+a_q.z*40.);
  gl_Position=vec4(x*2.-1., y*2.-1., 0., 1.);
  gl_PointSize=(1.+2.6*z*z)*u_dpr;
  v_c=vec4(vec3(.80,.88,1.), .10+.30*z*z);
}`;
