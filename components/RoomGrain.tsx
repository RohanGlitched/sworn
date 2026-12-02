"use client";
import { useEffect, useRef } from "react";

// The room: felt grain under one raking light. One full-screen triangle, drawn at
// reduced resolution, only when the size, theme or light position changes.
// Without WebGL the CSS gradient underneath is the room.

const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FS = `precision mediump float;
uniform vec2 uRes;uniform vec2 uL;uniform float uR;uniform vec3 uDark;uniform vec3 uLit;uniform float uGrain;uniform float uSeed;
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p*=2.07;a*=.5;}return v;}
void main(){
 vec2 fc=gl_FragCoord.xy; vec2 uv=fc/uRes; float asp=uRes.x/uRes.y;
 vec2 d=uv-vec2(uL.x,1.-uL.y); d.x*=asp;
 float pool=exp(-dot(d,d)/(uR*uR));
 float rake=smoothstep(1.2,-.2,uv.x*.8+(1.-uv.y)*.35);
 float fine=fbm(fc*.9+uSeed); float coarse=fbm(fc*.006+3.1);
 float hx=fbm((fc+vec2(1.,0.))*.9+uSeed)-fine;
 float L=clamp(pool*.9+rake*.18,0.,1.);
 vec3 col=mix(uDark,uLit,L);
 col*=1.-uGrain+uGrain*2.*(.43+.22*fine+.12*(coarse-.5));
 col+=vec3(hx*.22*L*uGrain*4.);
 float vig=smoothstep(1.3,.35,length((uv-.5)*vec2(asp*.9,1.)));
 col*=mix(.7,1.,vig);
 gl_FragColor=vec4(col,1.);
}`;

const hex = (s: string): [number, number, number] => {
  const m = s.trim().replace("#", "");
  const v = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

export function RoomGrain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false });
    } catch {
      gl = null;
    }
    if (!gl) {
      cv.style.display = "none";
      return;
    }
    const sh = (t: number, src: string) => {
      const s = gl!.createShader(t)!;
      gl!.shaderSource(s, src);
      gl!.compileShader(s);
      if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw new Error("shader");
      return s;
    };
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      gl.useProgram(prog);
    } catch {
      cv.style.display = "none";
      return;
    }
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl!.getUniformLocation(prog, n);
    const uRes = u("uRes"), uL = u("uL"), uR = u("uR"), uDark = u("uDark"), uLit = u("uLit"), uGrain = u("uGrain"), uSeed = u("uSeed");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const light = { x: 0.68, y: 0.16, tx: 0.68, ty: 0.16 };
    let pal = { dark: hex("#121614"), lit: hex("#3a423e"), grain: 0.11 };
    const readTheme = () => {
      const cs = getComputedStyle(document.documentElement);
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      pal = { dark: hex(cs.getPropertyValue("--room-deep") || "#121614"), lit: hex(cs.getPropertyValue("--room-lit") || "#3a423e"), grain: isLight ? 0.05 : 0.11 };
    };
    const size = () => {
      const q = Math.min(window.devicePixelRatio || 1, 1.5) * 0.55;
      cv.width = Math.max(1, Math.round(window.innerWidth * q));
      cv.height = Math.max(1, Math.round(window.innerHeight * q));
      gl!.viewport(0, 0, cv.width, cv.height);
    };
    const draw = () => {
      gl!.uniform2f(uRes, cv.width, cv.height);
      gl!.uniform2f(uL, light.x, light.y);
      gl!.uniform1f(uR, 0.62);
      gl!.uniform3f(uDark, ...pal.dark);
      gl!.uniform3f(uLit, ...pal.lit);
      gl!.uniform1f(uGrain, pal.grain);
      gl!.uniform1f(uSeed, 0);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    };
    let raf = 0;
    let easing = false;
    const tick = () => {
      raf = 0;
      light.x += (light.tx - light.x) * 0.08;
      light.y += (light.ty - light.y) * 0.08;
      draw();
      easing = Math.abs(light.tx - light.x) + Math.abs(light.ty - light.y) > 0.0015;
      if (easing) raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    readTheme();
    size();
    draw();
    cv.classList.add("on");
    const onResize = () => {
      size();
      kick();
    };
    const onMove = (e: PointerEvent) => {
      if (reduce || e.pointerType !== "mouse") return;
      light.tx = 0.68 + (e.clientX / window.innerWidth - 0.5) * 0.14;
      light.ty = 0.16 + (e.clientY / window.innerHeight - 0.5) * 0.1;
      kick();
    };
    const onTheme = () => {
      readTheme();
      kick();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("sworn:theme", onTheme);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("sworn:theme", onTheme);
    };
  }, []);
  return (
    <>
      <div className="room-fallback" aria-hidden="true" />
      <canvas ref={ref} className="room-gl" aria-hidden="true" />
    </>
  );
}
