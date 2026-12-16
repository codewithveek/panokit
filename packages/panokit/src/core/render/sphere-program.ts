import { createProgram, uniformsOf } from './gl-context';
import type { FrameInfo } from '../viewer/viewer-state';

/**
 * A panorama texture drawn by the ray shader: an equirectangular image (one texture, or two
 * halves when the image is wider than MAX_TEXTURE_SIZE) or a cube map.
 */
export interface SphereTex {
  cube: boolean;
  /** Equirect: [whole] or [left, right]. Cube: [cubemap]. */
  tex: WebGLTexture[];
  /** haov, vaov, vOffset in radians, and 1 when split into two textures. */
  geo: Float32Array;
  /** Background colour outside a partial panorama (RGBA, 0..1). */
  bg: Float32Array;
  /** Blur offset in texture coordinates, 0 for none. Used for previews. */
  blur: number;
}

// One full-screen triangle from gl_VertexID, no buffers.
const VS =
  'out vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}';

// Builds the view ray per pixel, then samples the cube, or the equirect with the seam fix.
const FS = `
in vec2 p;uniform mat3 R;uniform vec2 S;uniform vec4 G,B;uniform vec2 K;out vec4 o;
#ifdef CUBE
uniform samplerCube T;
void main(){vec3 d=normalize(R*vec3(p*S,-1));o=vec4(texture(T,vec3(d.xy,-d.z)).rgb,K.y);}
#else
uniform sampler2D T,U;
vec4 e(vec2 uv,vec2 dx,vec2 dy){if(G.w>0.){vec2 s=vec2(2,1);return uv.x<.5?textureGrad(T,uv*s,dx*s,dy*s):textureGrad(U,uv*s-vec2(1,0),dx*s,dy*s);}return textureGrad(T,uv,dx,dy);}
void main(){vec3 d=normalize(R*vec3(p*S,-1));vec4 c;
vec2 uv=vec2(atan(d.x,-d.z)/G.x+.5,.5-(asin(clamp(d.y,-1.,1.))-G.z)/G.y),dx=dFdx(uv),dy=dFdy(uv);
float w=fract(uv.x+.5),wx=dFdx(w),wy=dFdy(w);if(abs(wx)<abs(dx.x))dx.x=wx;if(abs(wy)<abs(dy.x))dy.x=wy;
if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1))))c=B;
else if(K.x>0.){vec2 a=vec2(K.x,0),b=vec2(0,K.x*2.);c=(e(uv,dx,dy)+e(uv+a,dx,dy)+e(uv-a,dx,dy)+e(uv+b,dx,dy)+e(uv-b,dx,dy))*.2;}
else c=e(uv,dx,dy);
o=vec4(c.rgb,K.y);}
#endif`;

export interface SphereProgram {
  draw(t: SphereTex, f: FrameInfo, alpha: number): void;
}

/** Builds the full-screen ray shaders used for equirect, cube and preview images. */
export function createSphereProgram(gl: WebGL2RenderingContext): SphereProgram {
  const progs = ['', '#define CUBE'].map((def) => {
    const prog = createProgram(gl, VS, def + FS);
    const u = uniformsOf(gl, prog, ['R', 'S', 'T', 'U', 'G', 'B', 'K']);
    gl.useProgram(prog);
    gl.uniform1i(u.U, 1);
    return [prog, u] as const;
  });
  return {
    draw(t, f, alpha) {
      const [prog, u] = progs[+t.cube];
      gl.useProgram(prog);
      gl.uniformMatrix3fv(u.R, false, f.rot);
      gl.uniform2fv(u.S, f.tan);
      gl.uniform4fv(u.G, t.geo);
      gl.uniform4fv(u.B, t.bg);
      gl.uniform2f(u.K, t.blur, alpha);
      const T = t.cube ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(T, t.tex[1] || t.tex[0]);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(T, t.tex[0]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
