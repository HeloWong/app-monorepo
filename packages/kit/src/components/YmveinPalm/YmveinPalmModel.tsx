import { useEffect, useRef, useState } from 'react';

import { Image, Stack } from '@onekeyhq/components';
import { OneKeyLocalError } from '@onekeyhq/shared/src/errors';

import { YMVEIN_PALM_LIGHTS, YMVEIN_PALM_STILL_IMAGE } from './types';
import {
  YMVEIN_PALM_BADGE_DATA_URL,
  YMVEIN_PALM_MESH_BASE64,
} from './ymveinPalmModelData.generated';

import type { IYmveinPalmModelProps } from './types';

// Shaders ported 1:1 from Ref/OneKey-Palm-Pro-UI-V2/palm-ui-assets/index.html.
const VERTEX_SHADER = `#version 300 es
layout(location=0) in vec4 pos;
layout(location=1) in vec4 attr;
uniform mat3 rot;
uniform vec2 scale;
out vec3 P,N;
out float ao;
flat out int kind;
void main(){
 P=pos.xyz/800.;
 N=vec3(pos.w,attr.xy)/32767.;
 ao=attr.z/32000.;
 kind=int(attr.w);
 vec3 q=rot*P;
 float w=1.-q.z/193.;
 gl_Position=vec4(q.xy*scale,-q.z/55.,w);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec3 P,N;
in float ao;
flat in int kind;
uniform mat3 rot;
uniform vec3 tint;
uniform float brightness,phase;
uniform int mode;
uniform sampler2D badge;
uniform float logoOpacity;
uniform int shape,site,ink;
vec3 logo(vec2 p,float size,vec3 surface,float sheen){
 vec2 tex=p*vec2(272.,-272.)/size/vec2(276.,268.)+vec2(.5,142./268.);
 vec3 t=texture(badge,tex).rgb; if(any(greaterThan(abs(tex-.5),vec2(.5))))return surface;
 float purple=clamp((t.b-t.g)*255./142.,0.,1.);
 float base=clamp((1.-t.g-purple*(144./255.))*255./226.,0.,1.);
 vec3 silver=vec3(.76,.785,.82);
 vec3 mark=(ink==2?silver:vec3(.624,.435,.992))*purple+(ink==0?vec3(.114):silver)*base;
 return mix(surface,surface*(1.-clamp(purple+base,0.,1.))+mark*sheen,logoOpacity);
}
out vec4 color;
float gauss(float x,float w){return exp(-x*x/(w*w));}
float box(float x,float l,float h,float w){return smoothstep(l-w,l+w,x)*(1.-smoothstep(h-w,h+w,x));}
float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
 vec3 n=normalize(rot*N),q=rot*P,v=normalize(vec3(0,0,193)-q),R=reflect(-v,n);
 float nv=clamp(dot(v,n),0.,1.),f=pow(1.-nv,4.);
 float r=length(P.xy);
 float grain=noise(gl_FragCoord.xy)-.5;
 vec3 c;
 if(kind==6){color=vec4(.026,.028,.030,1.);return;}
 if(kind==2){
 vec3 ray=transpose(rot)*refract(-v,n,1./1.51);
 vec2 uv=P.xy+ray.xy*(1.2/max(.48,-ray.z));
 float radius=length(uv);
 float angle=atan(uv.x,uv.y);
 float sdf=abs(radius-25.59)-(shape==0?2.01:(shape==1?1.5:1.));
 float aa=clamp(.48*(length(dFdx(uv))+length(dFdy(uv))),.022,.35);
 float mask=1.-smoothstep(-aa,aa,sdf);
 float d=max(0.,sdf);
 float light=brightness;
 if(mode==1)light*=.12+.88*(.5-.5*cos(phase));
 if(mode==2)light*=.065+.935*pow(.5+.5*cos(angle-phase),6.);
 float a=R.x*.67+R.y*.74;
 float edge=R.y+.57*R.z;
 float reflection=.105*box(edge,.034,.49,.028)*gauss(edge-.035,.22)
 +.039*gauss(edge-.045,.13)+.035*gauss(a-.78,.1)
 +.22*box(a,-.96,-.86,.035)+.018*gauss(R.x+.38,.30);
 float glass=.039+.027*smoothstep(-32.,32.,P.y)+reflection+.30*f;
 glass+=.09*gauss(r-31.43,.065)-.026*gauss(r-31.22,.16);
 if(N.z<.8)glass=.075+.15*nv;
 c=vec3(.89,.95,1.)*glass;
 if(site!=2 && N.z>.8){
 vec3 base=vec3(.89,.95,1.)*(glass-reflection);
 c=logo(uv+vec2(0.,site==0?0.:15.0),site==0?13.:9.,base,.99-.35*f)+vec3(.89,.95,1.)*reflection;
 }
 vec3 through=tint*(mask*.97+.14*gauss(d,.32)+.126*gauss(d,1.)+.064*gauss(d,2.7)+.028*gauss(d,5.2));
 c+=((1.-.65*f)*light*through+vec3(.044*mask))*(1.-smoothstep(30.,31.65,radius));
 c+=grain*.004;
 }else{
 float h=R.y+.12*R.x;
 float band=.35*gauss(h-.61,.29)+.135*gauss(h-.64,.145)
 +.33*gauss(h+.59,.22)+.11*gauss(h+.92,.22)
 +.17*gauss(R.x-.76,.22)+.065*gauss(R.x+.49,.20);
 float env=.119+.062*(n.y+.5)+.051*nv+band*(.87+.32*f)+.12*f;
 env+=.14*gauss(R.z-.4,.12)*smoothstep(-.1,.7,R.y);
 float occ=clamp(ao,0.,1.);
 if(kind==0){
 if(r<33.5&&P.z>7.95)env*=.60;
 if(r<32.1)env*=.5;
 if(P.z< -5.95&&r<34.6)env*=.64;
 }else if(kind==1){
 env=.18+.127*nv+.16*n.y+.27*band+.052*R.x;
 if(P.z> -9.4)env*=.78;
 }else{env=.06+.25*band+.075*nv;}
 env*=.12+.88*pow(occ,.65);
 c=vec3(.97,.986,1.)*(env+grain*(.018+.041*env));
 }
 if(site==2 && kind==0 && r>34.2 && P.x<0.)c=logo(vec2(P.z-.7,atan(P.y,-P.x)*34.7),9.,c,.86+.23*nv);
 color=vec4(c,1.);
}`;

const UNIFORM_NAMES = [
  'logoOpacity',
  'shape',
  'site',
  'ink',
  'rot',
  'scale',
  'brightness',
  'phase',
  'mode',
  'tint',
] as const;

const DEFAULT_PITCH = -0.53;
const LIGHT_SPEED = 5;

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

let cachedMesh: Uint8Array | null = null;
function getMeshBytes(): Uint8Array {
  if (!cachedMesh) {
    cachedMesh = decodeBase64(YMVEIN_PALM_MESH_BASE64);
  }
  return cachedMesh;
}

function compileProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  if (!program) throw new OneKeyLocalError('createProgram failed');
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new OneKeyLocalError('createShader failed');
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new OneKeyLocalError(
        gl.getShaderInfoLog(shader) || 'shader compile failed',
      );
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new OneKeyLocalError(
      gl.getProgramInfoLog(program) || 'program link failed',
    );
  }
  return program;
}

// Desktop / web: interactive WebGL2 replica of the GK1211 accessory.
export function YmveinPalmModel({
  light = 'scanning',
  interactive = true,
  ...rest
}: IYmveinPalmModelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const lightRef = useRef(light);
  lightRef.current = light;
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || failed) return undefined;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      setFailed(true);
      return undefined;
    }

    const pi = Math.PI;
    let disposed = false;
    let frame = 0;
    let last = 0;
    let visible = true;
    let phase = pi;
    let pitchNow = DEFAULT_PITCH;
    let yawNow = 0;
    let zoomNow = 1;
    let pitch = pitchNow;
    let yaw = yawNow;
    let zoom = zoomNow;
    let draw: (() => void) | null = null;
    const points = new Map<number, [number, number]>();
    let previousTap: { time: number; x: number; y: number } | null = null;
    const clamp = (v: number, l: number, h: number) =>
      Math.min(h, Math.max(l, v));

    const tick = (t: number) => {
      frame = 0;
      if (disposed || !visible || document.hidden) return;
      const elapsed = last ? Math.min(0.2, (t - last) / 1000) : 0;
      last = t;
      phase = (phase + elapsed * (0.44 + 0.35 * LIGHT_SPEED)) % (2 * pi);
      const k = 1 - Math.exp(-elapsed * (points.size ? 28 : 12));
      pitchNow += (pitch - pitchNow) * k;
      yawNow += (yaw - yawNow) * k;
      zoomNow += (zoom - zoomNow) * k;
      draw?.();
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      invalidate();
    };
    function invalidate() {
      if (draw && !frame && visible && !disposed && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    }
    const turn = (dx: number, dy: number) => {
      yaw += dx;
      pitch = clamp(pitch + dy, -pi / 2, pi / 2);
    };
    const reset = () => {
      yaw = Math.round(yawNow / (2 * pi)) * 2 * pi;
      pitch = DEFAULT_PITCH;
      zoom = 1;
    };
    const scaleBy = (r: number) => {
      zoom = clamp(zoom * r, 0.6, 2.1);
    };
    const gap = () => {
      const [a, b] = [...points.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!interactiveRef.current) return;
      if (e.pointerType === 'touch') {
        if (
          points.size === 0 &&
          previousTap &&
          e.timeStamp - previousTap.time < 300 &&
          Math.hypot(e.clientX - previousTap.x, e.clientY - previousTap.y) < 24
        ) {
          reset();
        }
        previousTap = points.size
          ? null
          : { time: e.timeStamp, x: e.clientX, y: e.clientY };
      }
      canvas.setPointerCapture(e.pointerId);
      points.set(e.pointerId, [e.clientX, e.clientY]);
    };
    const onPointerMove = (e: PointerEvent) => {
      const prev = points.get(e.pointerId);
      if (!prev) return;
      const d = points.size === 2 ? gap() : 0;
      points.set(e.pointerId, [e.clientX, e.clientY]);
      const rate = clamp(
        4 / Math.min(canvas.clientWidth, canvas.clientHeight),
        0.007,
        0.027,
      );
      if (d > 0) scaleBy(gap() / d);
      else if (points.size === 1)
        turn((e.clientX - prev[0]) * rate, (e.clientY - prev[1]) * rate);
    };
    const onPointerUp = (e: PointerEvent) => {
      points.delete(e.pointerId);
    };
    const onDblClick = () => {
      if (interactiveRef.current) reset();
    };
    const onWheel = (e: WheelEvent) => {
      // Page scroll wins unless the user explicitly zooms.
      if (!interactiveRef.current || !e.ctrlKey) return;
      e.preventDefault();
      scaleBy(
        Math.exp(
          -clamp(e.deltaY * (e.deltaMode ? 16 : 1), -160, 160) * 0.001_25,
        ),
      );
    };
    const onContextLost = () => setFailed(true);
    const onVisibility = () => {
      last = 0;
      invalidate();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('lostpointercapture', onPointerUp);
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', onContextLost);
    document.addEventListener('visibilitychange', onVisibility);

    const resizeObserver = new ResizeObserver(() => invalidate());
    const intersectionObserver = new IntersectionObserver(([item]) => {
      visible = item.isIntersecting;
      last = 0;
      invalidate();
    });

    const init = (badge: HTMLImageElement) => {
      const program = compileProgram(gl);
      gl.useProgram(program);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      const raw = getMeshBytes();
      const count = new DataView(
        raw.buffer,
        raw.byteOffset,
        raw.byteLength,
      ).getUint32(0, true);
      const indices = new Uint16Array(
        raw.buffer,
        raw.byteOffset + 4 + 16 * count,
        (raw.byteLength - 4 - 16 * count) / 2,
      );
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        raw.subarray(4, 4 + 16 * count),
        gl.STATIC_DRAW,
      );
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      for (let j = 0; j < 2; j += 1) {
        gl.enableVertexAttribArray(j);
        gl.vertexAttribPointer(j, 4, gl.SHORT, false, 16, 8 * j);
      }
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        badge,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR,
      );
      const u = Object.fromEntries(
        UNIFORM_NAMES.map((k) => [k, gl.getUniformLocation(program, k)]),
      ) as Record<(typeof UNIFORM_NAMES)[number], WebGLUniformLocation | null>;
      gl.clearColor(0, 0, 0, 0);

      draw = () => {
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (!w || !h) return;
        const dpr = Math.max(
          1,
          Math.min(2.25, devicePixelRatio * 1.5, 2600 / Math.max(w, h)),
        );
        if (
          canvas.width !== Math.round(w * dpr) ||
          canvas.height !== Math.round(h * dpr)
        ) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          gl.viewport(0, 0, canvas.width, canvas.height);
        }
        const size = Math.min(w * 0.9, h * 0.84) * zoomNow;
        const a = Math.cos(yawNow);
        const b = Math.sin(yawNow);
        const c = Math.cos(pitchNow);
        const d = Math.sin(pitchNow);
        const cfg = YMVEIN_PALM_LIGHTS[lightRef.current];
        gl.uniformMatrix3fv(u.rot, false, [
          a,
          b * d,
          -b * c,
          0,
          c,
          d,
          b,
          -a * d,
          a * c,
        ]);
        gl.uniform2f(u.scale, size / 35 / w, size / 35 / h);
        gl.uniform3fv(u.tint, cfg.tint);
        gl.uniform1f(u.brightness, 1);
        gl.uniform1i(u.mode, cfg.mode);
        gl.uniform1f(u.phase, cfg.mode === 0 ? pi : phase);
        gl.uniform1f(u.logoOpacity, 0.2);
        gl.uniform1i(u.site, 1);
        gl.uniform1i(u.ink, 0);
        gl.uniform1i(u.shape, 1);
        // eslint-disable-next-line no-bitwise
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
        const shadow = shadowRef.current;
        if (shadow) {
          shadow.style.width = `${size * (0.55 + 0.64 * Math.abs(a))}px`;
          shadow.style.height = `${size * 0.108}px`;
          shadow.style.top = `${h / 2 + size * 0.54}px`;
        }
      };
      resizeObserver.observe(canvas);
      intersectionObserver.observe(canvas);
      invalidate();
    };

    const badge = new globalThis.Image();
    badge.onload = () => {
      if (disposed) return;
      try {
        init(badge);
      } catch {
        setFailed(true);
      }
    };
    badge.onerror = () => setFailed(true);
    badge.src = YMVEIN_PALM_BADGE_DATA_URL;

    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('lostpointercapture', onPointerUp);
      canvas.removeEventListener('dblclick', onDblClick);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      document.removeEventListener('visibilitychange', onVisibility);
      // Release the GPU context right away: dialogs may mount several models.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [failed]);

  return (
    <Stack position="relative" overflow="hidden" {...rest}>
      {failed ? (
        <Image
          source={YMVEIN_PALM_STILL_IMAGE}
          width="100%"
          height="100%"
          resizeMode="contain"
        />
      ) : (
        <>
          <div
            ref={shadowRef}
            style={{
              position: 'absolute',
              left: '50%',
              transform: 'translate(-50%,-50%)',
              background:
                'radial-gradient(ellipse closest-side,#14182055,#20293520 38%,transparent 100%)',
              filter: 'blur(4px)',
              pointerEvents: 'none',
            }}
          />
          <canvas
            ref={canvasRef}
            aria-label="YMVEIN Palm Pro (GK1211) 3D model"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              touchAction: 'none',
              cursor: interactive ? 'grab' : 'default',
            }}
          />
        </>
      )}
    </Stack>
  );
}
