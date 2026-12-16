import type { SourceContext } from '../core/viewer/viewer-state';

/** Draws one textured tile quad on the cube, projected by the view. */
const VS = `uniform mat3 R,F;uniform vec2 S;uniform vec4 Q,W;out vec2 t;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1),a=mix(Q.xy,Q.zw,c);
vec3 v=(F[0]+a.x*F[1]+a.y*F[2])*R;gl_Position=vec4(v.x/S.x,v.y/S.y,0,-v.z);t=mix(W.xy,W.zw,c);}`;
const FS = `uniform sampler2D T;uniform float A;in vec2 t;out vec4 o;
void main(){o=vec4(texture(T,t).rgb,A);}`;

const NAMES = ['R', 'F', 'S', 'Q', 'W', 'A'] as const;

export interface TileProgram {
  /** Sets the view for the frame. */
  begin(rot: Float32Array, tan: Float32Array): void;
  /**
   * Draws the face area `q` = [a0, b0, a1, b1] of face basis `face`, with the texture area
   * `w` = [u0, v0, u1, v1] of `tex`, at opacity `alpha`.
   */
  draw(
    tex: WebGLTexture,
    face: Float32Array,
    q: Float32Array,
    w: Float32Array,
    alpha: number,
  ): void;
}

// One program per texture pool, which the viewer makes anew for each WebGL context (the
// context object itself stays the same after a context loss).
const programs = new WeakMap<object, TileProgram>();

export function tileProgram(ctx: Pick<SourceContext, 'gl' | 'program' | 'textures'>): TileProgram {
  const gl = ctx.gl;
  let p = programs.get(ctx.textures);
  if (p) return p;
  const prog = ctx.program(VS, FS);
  const u = {} as Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
  for (const n of NAMES) u[n] = gl.getUniformLocation(prog, n);
  p = {
    begin(rot, tan) {
      gl.useProgram(prog);
      gl.uniformMatrix3fv(u.R, false, rot);
      gl.uniform2fv(u.S, tan);
      gl.activeTexture(gl.TEXTURE0);
    },
    draw(tex, face, q, w, alpha) {
      gl.uniformMatrix3fv(u.F, false, face);
      gl.uniform4fv(u.Q, q);
      gl.uniform4fv(u.W, w);
      gl.uniform1f(u.A, alpha);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
  programs.set(ctx.textures, p);
  return p;
}
