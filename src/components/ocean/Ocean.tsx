"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Flag } from "@/components/Flag";
import { COUNTRY_DOCS } from "@/lib/docsCountries";
import { jurisdiction, type CountryCode } from "@/lib/tax";
import { LATTICE, LATTICE_CODES, LATTICE_COUNT } from "@/lib/world";
import { BEAD_VS, DOT_FS, MAP_VS, SKIN_FS, SKIN_VS, SPECK_VS, STRAND_FS, STRAND_VS, WATER_FS, WATER_VS } from "./shaders";
import { oceanState, onOcean, PLACE } from "./state";

/**
 * The water behind the site, and the jellyfish that lives in it.
 *
 * The page places the jellyfish with ordinary layout: any element with `data-medusa` is a berth, and
 * it swims to the one nearest the middle of the screen. Options on the berth:
 *   data-medusa="pin"   show the selected country's label on the bell
 *   data-dim="0.4"      fade it (when text sits on top)
 * An element with `data-covers-water` that fills the screen pauses drawing.
 *
 * It backs away from the cursor, bolts when clicked, and always comes back. With reduced motion it
 * holds still and only redraws when something changes.
 */

const TH_MAX = 2.05;
const MAX_DPR = 1.75;
const STRANDS = 27;
const SEGMENTS = 56;
const TAU = Math.PI * 2;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => {
  const x = clamp((v - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Mirrors bell() + tip() in shaders.ts for one map point; returns bell radii from the centre. */
function bellPoint(lat: number, lon: number, rot: number, tilt: number, pulse: number, driftX: number) {
  const th = (Math.PI / 2 - lat) * 0.805;
  const ph = lon + rot;
  const k = th / TH_MAX;
  const skirt = smooth(0.4, 1, k);
  const r = Math.sin(th) * (1 - 0.05 * pulse) * (1 - 0.2 * pulse * skirt);
  const y0 = Math.cos(th) * 0.84 + 0.1 * pulse * (1 - k);
  const z0 = r * Math.cos(ph);
  const x = r * Math.sin(ph);
  const y = y0 * Math.cos(tilt) - z0 * Math.sin(tilt);
  const z = y0 * Math.sin(tilt) + z0 * Math.cos(tilt);
  const a = -driftX * 0.22;
  const p = 1 / (1 - z * 0.16);
  return { x: (x * Math.cos(a) - y * Math.sin(a)) * p, y: (x * Math.sin(a) + y * Math.cos(a)) * p, z };
}

/** Land dots as [lat, lon, country index]; small countries the lattice misses get a cluster of their own. */
function mapDots(): Float32Array {
  const flat = LATTICE.replace(/(\D)(\d+)/g, (_, c: string, n: string) => c.repeat(Number(n)));
  const out: number[] = [];
  const rad = Math.PI / 180;
  const seen = new Array<number>(LATTICE_CODES.length).fill(0);
  for (let i = 0; i < LATTICE_COUNT; i++) {
    const ch = flat[i];
    if (ch === "." || ch === undefined) continue;
    const tag = ch === "#" ? -1 : ch.charCodeAt(0) - 97;
    if (tag >= 0) seen[tag]++;
    out.push(Math.asin(1 - (2 * (i + 0.5)) / LATTICE_COUNT), (((i * 137.50776405003785 + 180) % 360) - 180) * rad, tag);
  }
  LATTICE_CODES.forEach((code, tag) => {
    if (seen[tag] >= 10) return;
    const [lat, lon] = PLACE[code];
    for (let k = 0; k < 7; k++) {
      const a = (k * TAU) / 6;
      const d = k === 6 ? 0 : 1.3;
      out.push((lat + d * Math.sin(a)) * rad, (lon + (d * Math.cos(a)) / Math.cos(lat * rad)) * rad, tag);
    }
  });
  return new Float32Array(out);
}

export function Ocean() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!gl || gl.isContextLost()) return setFailed(true);

    const program = (vs: string, fs: string) => {
      const p = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
      const at = new Map<string, WebGLUniformLocation | null>();
      const loc = (name: string) => {
        if (!at.has(name)) at.set(name, gl.getUniformLocation(p, name));
        return at.get(name)!;
      };
      return { p, loc };
    };
    const mesh = (data: Float32Array, size: number, index?: Uint16Array) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
      if (index) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      }
      gl.bindVertexArray(null);
      return { vao, count: index ? index.length : data.length / size };
    };

    type Program = ReturnType<typeof program>;
    let water: Program, skin: Program, map: Program, strands: Program, beads: Program, specks: Program;
    try {
      water = program(WATER_VS, WATER_FS);
      skin = program(SKIN_VS, SKIN_FS);
      map = program(MAP_VS, DOT_FS);
      strands = program(STRAND_VS, STRAND_FS);
      beads = program(BEAD_VS, DOT_FS);
      specks = program(SPECK_VS, DOT_FS);
    } catch (e) {
      console.warn("Ocean: falling back to a still background.", e);
      return setFailed(true);
    }

    // Geometry
    const RINGS = 36;
    const AROUND = 160;
    const skinVerts = new Float32Array((RINGS + 1) * (AROUND + 1) * 2);
    const skinIndex = new Uint16Array(RINGS * AROUND * 6);
    for (let i = 0, v = 0, f = 0; i <= RINGS; i++)
      for (let j = 0; j <= AROUND; j++) {
        skinVerts[v++] = i / RINGS;
        skinVerts[v++] = j / AROUND;
        if (i < RINGS && j < AROUND) {
          const a = i * (AROUND + 1) + j;
          skinIndex.set([a, a + 1, a + AROUND + 1, a + 1, a + AROUND + 2, a + AROUND + 1], f);
          f += 6;
        }
      }
    const skinMesh = mesh(skinVerts, 2, skinIndex);
    const mapMesh = mesh(mapDots(), 3);
    const strandVerts: number[] = [];
    const strandIndex: number[] = [];
    for (let id = 0; id < STRANDS; id++)
      for (let i = 0; i <= SEGMENTS; i++) {
        const a = strandVerts.length / 3;
        strandVerts.push(id, i / SEGMENTS, -1, id, i / SEGMENTS, 1);
        if (i < SEGMENTS) strandIndex.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    const strandMesh = mesh(new Float32Array(strandVerts), 3, new Uint16Array(strandIndex));
    // Deterministic scatter, so every visit looks composed the same way
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const beadVerts: number[] = [];
    for (let id = 0; id < 22; id++) for (let i = 0; i < 16; i++) beadVerts.push(id, rnd(), rnd());
    const beadMesh = mesh(new Float32Array(beadVerts), 3);
    const speckMesh = mesh(new Float32Array(Array.from({ length: 330 }, rnd)), 3);

    // Motion
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rad = Math.PI / 180;
    const face = (c: CountryCode) => {
      const [lat, lon] = PLACE[c];
      return { rot: -lon * rad, tilt: clamp((lat - 4) * rad * 0.62 + 0.12, -0.12, 0.62) };
    };
    const first = face(oceanState().country);
    const m = {
      x: 0, y: 0, vx: 0, vy: 0, r: 0, dim: 1, placed: false,
      rot: first.rot - (reduced ? 0 : 2.4), rotV: 0, lag: first.rot - (reduced ? 0 : 3.4), tilt: first.tilt,
      phase: 0, pulse: 0, flow: 0, rush: 0, depth: 0, driftX: 0, driftY: 0, fearX: 0, fearY: 0, alarm: 0, pin: 0, flash: 0,
    };
    let lastCountry = oceanState().country;
    const mouse = { x: -1e4, y: -1e4 };

    let raf = 0;
    let last = performance.now();
    const t0 = last;

    const berth = () => {
      let best: Berth | null = null;
      let near = Infinity;
      const mid = window.innerHeight / 2;
      document.querySelectorAll<HTMLElement>("[data-medusa]").forEach((el) => {
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) return;
        const y = b.top + b.height / 2;
        const off = Math.abs(clamp(mid, b.top, b.bottom) - mid) + Math.abs(y - mid) * 0.01;
        if (off >= near) return;
        near = off;
        best = { x: b.left + b.width / 2, y, r: Math.min(b.width, b.height) / 2, dim: Number(el.dataset.dim ?? 1), pin: el.dataset.medusa === "pin" };
      });
      return best as Berth | null;
    };

    type Berth = { x: number; y: number; r: number; dim: number; pin: boolean };

    /** Advances the jellyfish by one short step, so its motion is the same at any frame rate. */
    const swim = (dt: number, t: number, to: Berth, f: { rot: number; tilt: number }) => {
      const ease = (rate: number) => 1 - Math.exp(-dt * rate);
      m.rush += (oceanState().rush - m.rush) * ease(2.5);
      m.alarm *= Math.exp(-dt * 1.1);
      m.flash *= Math.exp(-dt * 1.6);

      // Bell beat: a quick squeeze, then a slow opening. The squeeze is what pushes it along.
      const away = Math.hypot(to.x - m.x, to.y - m.y) / Math.max(60, m.r);
      const hurry = clamp(m.alarm + m.rush * 0.55 + away * 0.45, 0, 1);
      m.phase = (m.phase + dt * (0.27 + hurry * 0.95)) % 1;
      const squeeze = m.phase < 0.26 ? smooth(0, 0.26, m.phase) : 1 - smooth(0.26, 1, m.phase);
      m.pulse += (squeeze * (0.72 + 0.28 * hurry) - m.pulse) * ease(16);

      // Keeps clear of the cursor
      const dx = m.x - mouse.x;
      const dy = m.y - mouse.y;
      const dist = Math.hypot(dx, dy) || 1;
      const fear = smooth(1.15, 0.35, dist / Math.max(1, m.r));
      m.fearX += ((dx / dist) * fear * m.r * 0.2 - m.fearX) * ease(3);
      m.fearY += ((dy / dist) * fear * m.r * 0.14 - m.fearY) * ease(3);

      const thrust = 0.8 + 1.2 * m.pulse;
      const bob = Math.sin(m.phase * TAU) * m.r * 0.035;
      m.vx += ((to.x + m.fearX - m.x) * 9 * thrust - m.vx * 5.2) * dt;
      m.vy += ((to.y + m.fearY - bob - m.y) * 9 * thrust - m.vy * 5.2) * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.r += (to.r - m.r) * ease(3.2);
      m.dim += (to.dim - m.dim) * ease(4);

      m.rotV += (wrap(f.rot - m.rot) * 16 - m.rotV * 7) * dt;
      m.rot += m.rotV * dt;
      m.lag += (m.rot - m.lag) * ease(1.7);
      m.tilt += (f.tilt - m.tilt) * ease(3);
      m.driftX += (clamp((-m.vx / Math.max(80, m.r)) * 0.9, -1.3, 1.3) + 0.14 * Math.sin(t * 0.31) - m.driftX) * ease(2.4);
      m.driftY += (clamp((m.vy / Math.max(80, m.r)) * 0.5, -0.9, 0.5) - m.driftY) * ease(2.4);
      m.flow += dt * (0.022 + m.rush * 0.34 + m.alarm * 0.1);
      m.pin += ((to.pin && away < 0.7 ? 1 : 0) - m.pin) * ease(6);
    };

    // Under about 24 fps: draw fewer pixels rather than fewer frames (30 fps is a browser saving battery)
    let quality = 1;
    let slow = 0;

    const draw = (now: number) => {
      const elapsed = clamp((now - last) / 1000, 0, 0.25);
      last = now;
      slow = elapsed > 0.042 && elapsed < 0.2 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 45 && quality > 0.7) {
        quality -= 0.2;
        slow = 0;
      }
      const t = reduced ? 12 : (now - t0) / 1000;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR) * quality;
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);

      const state = oceanState();
      const to: Berth = berth() ?? { x: vw * 0.7, y: -vh, r: m.r || 200, dim: 0, pin: false };
      if (!m.placed) {
        // Arrives from below, once
        m.placed = true;
        Object.assign(m, { x: to.x - (reduced ? 0 : vw * 0.05), y: reduced ? to.y : vh + to.r * 0.9, r: to.r, dim: to.dim });
      }
      const f = face(state.country);
      if (state.country !== lastCountry) {
        lastCountry = state.country;
        m.flash = 1;
        m.alarm = Math.max(m.alarm, 0.35);
      }
      const room = Math.max(1, document.documentElement.scrollHeight - vh);
      const depth = clamp(window.scrollY / Math.max(room, vh * 1.5), 0, 1) * 1.05;
      if (reduced) {
        Object.assign(m, { x: to.x, y: to.y, r: to.r, dim: to.dim, rot: f.rot, lag: f.rot, tilt: f.tilt, pulse: 0.15, pin: to.pin ? 1 : 0, driftX: 0.12, driftY: 0, flash: 0, depth });
      } else {
        const steps = Math.max(1, Math.ceil(elapsed / 0.0125));
        for (let i = 0; i < steps; i++) swim(elapsed / steps, t, to, f);
        m.depth += (depth - m.depth) * (1 - Math.exp(-elapsed * 6));
      }

      // Water
      gl.disable(gl.BLEND);
      gl.useProgram(water.p);
      gl.uniform2f(water.loc("u_res"), w, h);
      gl.uniform1f(water.loc("u_t"), t);
      gl.uniform1f(water.loc("u_depth"), m.depth);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(specks.p);
      gl.uniform2f(specks.loc("u_res"), w, h);
      gl.uniform1f(specks.loc("u_t"), t);
      gl.uniform1f(specks.loc("u_scroll"), (window.scrollY / vh) * 0.35);
      gl.uniform1f(specks.loc("u_dpr"), dpr);
      gl.uniform1f(specks.loc("u_dim"), 1);
      gl.bindVertexArray(speckMesh.vao);
      gl.drawArrays(gl.POINTS, 0, speckMesh.count);

      // Jellyfish, back to front
      if (m.dim > 0.01 && m.y > -m.r * 4.5 && m.y < vh + m.r * 1.6) {
        const bind = (q: Program) => {
          gl.useProgram(q.p);
          gl.uniform2f(q.loc("u_res"), w, h);
          gl.uniform2f(q.loc("u_pos"), m.x * dpr, h - m.y * dpr);
          gl.uniform1f(q.loc("u_r"), m.r * dpr);
          gl.uniform1f(q.loc("u_t"), t);
          gl.uniform1f(q.loc("u_pulse"), m.pulse);
          gl.uniform1f(q.loc("u_rot"), m.rot);
          gl.uniform1f(q.loc("u_lag"), m.lag);
          gl.uniform1f(q.loc("u_tilt"), m.tilt);
          gl.uniform2f(q.loc("u_drift"), m.driftX, m.driftY);
          gl.uniform1f(q.loc("u_calm"), 1 - clamp(m.rush * 0.55 + m.alarm * 0.5, 0, 0.85));
          gl.uniform1f(q.loc("u_dpr"), dpr);
          gl.uniform1f(q.loc("u_dim"), m.dim);
        };
        bind(strands);
        gl.bindVertexArray(strandMesh.vao);
        gl.drawElements(gl.TRIANGLES, strandMesh.count, gl.UNSIGNED_SHORT, 0);
        bind(beads);
        gl.uniform1f(beads.loc("u_flow"), m.flow);
        gl.uniform1f(beads.loc("u_rush"), m.rush);
        gl.bindVertexArray(beadMesh.vao);
        gl.drawArrays(gl.POINTS, 0, beadMesh.count);
        bind(skin);
        gl.bindVertexArray(skinMesh.vao);
        for (const scale of [0.66, 1]) {
          gl.uniform1f(skin.loc("u_scale"), scale);
          gl.drawElements(gl.TRIANGLES, skinMesh.count, gl.UNSIGNED_SHORT, 0);
        }
        bind(map);
        gl.uniform1f(map.loc("u_active"), LATTICE_CODES.indexOf(state.country));
        gl.uniform1f(map.loc("u_flash"), m.flash);
        gl.bindVertexArray(mapMesh.vao);
        gl.drawArrays(gl.POINTS, 0, mapMesh.count);
      }

      // The label hangs off the country's own dots
      const label = labelRef.current;
      if (label) {
        const [lat, lon] = PLACE[state.country];
        const p = bellPoint(lat * rad, lon * rad, m.rot, m.tilt, m.pulse, m.driftX);
        const show = m.pin * smooth(0.35, 0.75, p.z);
        label.style.opacity = show.toFixed(3);
        label.style.transform = `translate3d(${(m.x + p.x * m.r).toFixed(1)}px, ${(m.y - p.y * m.r).toFixed(1)}px, 0)`;
        label.style.visibility = show < 0.02 ? "hidden" : "visible";
      }
    };

    const covered = () => {
      const el = document.querySelector("[data-covers-water]");
      return !!el && el.getBoundingClientRect().top <= 0 && el.getBoundingClientRect().bottom >= window.innerHeight;
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!document.hidden && !covered()) draw(now);
    };
    let queued = 0;
    const redraw = () => {
      if (!queued) queued = requestAnimationFrame((now) => { queued = 0; draw(now); });
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };
    const onLeave = () => (mouse.x = mouse.y = -1e4);
    const onDown = (e: PointerEvent) => {
      // Touching the bell itself makes it bolt; clicks on controls near it don't count
      if (reduced || (e.target as Element | null)?.closest?.("a,button,input,select,label,[role=listbox],[role=dialog]")) return;
      const dx = m.x - e.clientX;
      const dy = m.y - e.clientY;
      const d = Math.hypot(dx, dy) || 1;
      if (d > m.r) return;
      m.alarm = 1;
      m.vx += (dx / d) * m.r * 3.4;
      m.vy += Math.min(-0.45, dy / d) * m.r * 3.4;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    const unsub = onOcean(() => reduced && redraw());
    let ro: ResizeObserver | undefined;
    if (reduced) {
      window.addEventListener("scroll", redraw, { passive: true });
      window.addEventListener("resize", redraw);
      ro = new ResizeObserver(redraw);
      ro.observe(document.body);
      redraw();
    } else raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(queued);
      unsub();
      ro?.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", redraw);
      window.removeEventListener("resize", redraw);
      // The context stays: React's development double-mount reuses this canvas
      for (const q of [water, skin, map, strands, beads, specks]) gl.deleteProgram(q.p);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {failed ? <div className="water-still absolute inset-0" /> : <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />}
      {!failed && (
        <div ref={labelRef} className="absolute left-0 top-0" style={{ visibility: "hidden" }}>
          <CountryLabel />
        </div>
      )}
    </div>
  );
}

function CountryLabel() {
  const code = useSyncExternalStore(onOcean, () => oceanState().country, () => oceanState().country);
  return (
    <>
    <svg width="34" height="34" className="absolute bottom-0 left-0 overflow-visible" fill="none" stroke="#fff" strokeWidth="1.75">
      <circle cx="0" cy="34" r="5" />
      <path d="M3.6 30.4L30 4" />
    </svg>
    <div className="absolute bottom-7 left-7 w-max max-w-[210px] rounded-[14px_14px_14px_3px] bg-white px-3 py-2 text-[#0a1148] shadow-[0_14px_30px_-10px_rgba(4,8,60,.55)]">
      <div className="flex items-center gap-2 text-[13px] font-semibold leading-tight">
        <Flag code={code} size={17} />
        {jurisdiction(code).name}
      </div>
      <div className="mt-1 hidden text-[11.5px] leading-snug text-[#3d4785] sm:block">{COUNTRY_DOCS[code].perps}</div>
    </div>
    </>
  );
}
