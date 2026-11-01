// v6 hero shader: domain-warped flow field rendered as glowing contour lines (orange + violet), reacts to the pointer. Raw WebGL, no library.
export function initGL(cv: HTMLCanvasElement) {
  const gl = cv.getContext('webgl', { antialias: false, alpha: true, powerPreference: 'low-power', premultipliedAlpha: false }); if (!gl) return; const dbg = gl.getExtension('WEBGL_debug_renderer_info'); const rn = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); if (!/[?&]gl=1/.test(location.search) && /swiftshader|llvmpipe|software|basic render/i.test(rn) || ((navigator as any).deviceMemory || 8) < 2) { cv.remove(); return; }
  const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const fs = `precision mediump float;uniform vec2 r;uniform float t;uniform vec2 m;uniform float dk;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
  void main(){vec2 uv=gl_FragCoord.xy/r;vec2 p=(gl_FragCoord.xy-.5*r)/r.y;
    float d=length(p-m);
    vec2 q=vec2(fbm(p*1.4+t*.04),fbm(p*1.4-t*.035+3.1));
    vec2 w=vec2(fbm(p*1.2+q*2.2+vec2(1.7,9.2)+t*.02),fbm(p*1.2+q*2.2+vec2(8.3,2.8)-t*.025));
    float f=fbm(p*1.1+w*1.6-.4*exp(-d*2.6)*normalize(p-m+.001));
    float bands=f*22.;float line=smoothstep(.80,.97,abs(fract(bands)-.5)*2.);
    float hot=smoothstep(.45,.8,f)*(.6+.7*exp(-d*2.));
    vec3 ink=mix(vec3(.97,.96,.95),vec3(.016,.016,.024),dk);
    vec3 o=vec3(1.,.31,0.),v=vec3(.55,.36,.96);
    vec3 tint=mix(v,o,smoothstep(.3,.7,uv.x+.25*sin(t*.1)+.2*(f-.5)));
    vec3 c=ink;
    c+=tint*line*(.10+.85*hot)*mix(.55,1.,dk);
    c+=tint*hot*hot*.22*dk;
    c+=o*.10*exp(-d*3.)*dk;
    float vig=1.-.85*pow(length((uv-.5)*vec2(1.,1.15))*1.25,2.2);
    c=mix(ink,c,clamp(vig,0.,1.));
    gl_FragColor=vec4(c,1.);}`;
  const sh = (ty: number, s: string) => { const o = gl.createShader(ty)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram()!; gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (k: string) => gl.getUniformLocation(pr, k);
  const dk = () => gl.uniform1f(U('dk'), document.documentElement.classList.contains('dark') ? 1 : 0); dk();
  new MutationObserver(dk).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  let mx = .35, my = .1, tx = .35, ty = .1, vis = true, raf = 0; const t0 = performance.now();
  const size = () => { const d = Math.min(devicePixelRatio, 1.5) * .6; cv.width = Math.max(1, cv.clientWidth * d); cv.height = Math.max(1, cv.clientHeight * d); gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U('r'), cv.width, cv.height); };
  size(); addEventListener('resize', size);
  addEventListener('pointermove', (e) => { const b = cv.getBoundingClientRect(); if (e.clientY > b.bottom) return; tx = ((e.clientX - b.left) - b.width / 2) / b.height; ty = -((e.clientY - b.top) - b.height / 2) / b.height; }, { passive: true });
  let reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0, slow = 0; const frame = (now = 0) => { if (now - last < 32) { raf = requestAnimationFrame(frame); return; } const st = performance.now(); last = now; mx += (tx - mx) * .04; my += (ty - my) * .04; gl.uniform2f(U('m'), mx, my); gl.uniform1f(U('t'), reduce ? 14 : (performance.now() - t0) / 1000 + 8); gl.drawArrays(gl.TRIANGLES, 0, 3); if (performance.now() - st > 20 && ++slow > 6) { reduce = true; } if (!reduce && vis && !document.hidden) raf = requestAnimationFrame(frame); };
  new IntersectionObserver(([e]) => { vis = e.isIntersecting; cancelAnimationFrame(raf); if (vis) frame(); }).observe(cv);
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden && vis) frame(); });
  frame(); cv.style.opacity = '1';
}
