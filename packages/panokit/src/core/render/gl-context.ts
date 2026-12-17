/** Creates a WebGL2 context for the viewer, or returns null when WebGL2 is not available. */
export function createGL(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
  } catch {
    return null;
  }
}

/** Compiles and links a program. In the dev build a failure throws with the GLSL log. */
export function createProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src);
    gl.compileShader(s);
    if (__DEV__ && !gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
      throw new Error('Panokit shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (__DEV__ && !gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error('Panokit program: ' + gl.getProgramInfoLog(p));
  return p;
}

/** Looks up uniform locations by name. */
export function uniformsOf<K extends string>(
  gl: WebGL2RenderingContext,
  p: WebGLProgram,
  names: K[],
): Record<K, WebGLUniformLocation | null> {
  const u = {} as Record<K, WebGLUniformLocation | null>;
  for (const n of names) u[n] = gl.getUniformLocation(p, n);
  return u;
}
