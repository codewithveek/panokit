import type { SourceContext } from '../core/viewer/viewer-state';

/**
 * Draws one textured tile on the cube, projected by the view. The tile arrives already
 * clipped to a near plane, as a fan of up to 5 face points `P` (see `draw`), so no vertex
 * sits at or behind the camera plane, where rasterisers lose the triangle.
 */
const VS = `uniform mat3 R,F;uniform vec2 S,P[5];uniform vec4 Q,W;out vec2 t;
void main(){vec2 a=P[gl_VertexID];vec3 v=(F[0]+a.x*F[1]+a.y*F[2])*R;
gl_Position=vec4(v.x/S.x,v.y/S.y,0,-v.z);t=W.xy+(a-Q.xy)/(Q.zw-Q.xy)*(W.zw-W.xy);}`;
const FS = `uniform sampler2D T;uniform float A;in vec2 t;out vec4 o;
void main(){o=vec4(texture(T,t).rgb,A);}`;

const NAMES = ['R', 'F', 'S', 'P', 'Q', 'W', 'A'] as const;

/** Points nearer than this (in units of the cube's half size) are clipped away. */
const NEAR = 0.1;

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

/**
 * Clips the quad `q` of a face against the plane at depth `NEAR` and writes the polygon's
 * face points to `out` (up to 5). `rot` is the camera-to-world rotation, column-major.
 * Depth is linear in the face coordinates, so this is a 2D clip. Returns the point count.
 */
export function clipNear(
  rot: ArrayLike<number>,
  face: ArrayLike<number>,
  q: ArrayLike<number>,
  out: Float32Array,
): number {
  // depth(a, b) = -(Z · (C + a U + b V)), with Z the camera's +Z axis in world space.
  const zc = -(rot[6] * face[0] + rot[7] * face[1] + rot[8] * face[2]);
  const za = -(rot[6] * face[3] + rot[7] * face[4] + rot[8] * face[5]);
  const zb = -(rot[6] * face[6] + rot[7] * face[7] + rot[8] * face[8]);
  let n = 0;
  for (let i = 0; i < 4; i++) {
    // Corners in order around the quad: (a0,b0) (a1,b0) (a1,b1) (a0,b1).
    const a = q[i === 1 || i === 2 ? 2 : 0];
    const b = q[i > 1 ? 3 : 1];
    const j = (i + 1) & 3;
    const a2 = q[j === 1 || j === 2 ? 2 : 0];
    const b2 = q[j > 1 ? 3 : 1];
    const d = zc + a * za + b * zb - NEAR;
    const d2 = zc + a2 * za + b2 * zb - NEAR;
    if (d >= 0) {
      out[n * 2] = a;
      out[n * 2 + 1] = b;
      n++;
    }
    if (d >= 0 !== d2 >= 0) {
      const k = d / (d - d2);
      out[n * 2] = a + (a2 - a) * k;
      out[n * 2 + 1] = b + (b2 - b) * k;
      n++;
    }
  }
  return n;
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
  const pts = new Float32Array(10);
  let view: Float32Array = pts;
  p = {
    begin(rot, tan) {
      view = rot;
      gl.useProgram(prog);
      gl.uniformMatrix3fv(u.R, false, rot);
      gl.uniform2fv(u.S, tan);
      gl.activeTexture(gl.TEXTURE0);
    },
    draw(tex, face, q, w, alpha) {
      const n = clipNear(view, face, q, pts);
      if (n < 3) return;
      gl.uniformMatrix3fv(u.F, false, face);
      gl.uniform2fv(u.P, pts);
      gl.uniform4fv(u.Q, q);
      gl.uniform4fv(u.W, w);
      gl.uniform1f(u.A, alpha);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.drawArrays(gl.TRIANGLE_FAN, 0, n);
    },
  };
  programs.set(ctx.textures, p);
  return p;
}
