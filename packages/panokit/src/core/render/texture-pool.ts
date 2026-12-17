/** An image that can be uploaded to a texture. ImageBitmaps are closed after upload. */
export type Decoded = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

/** Creates and deletes textures and counts the live ones, so leaks show up in tests. */
export interface TexturePool {
  gl: WebGL2RenderingContext;
  create(): WebGLTexture;
  remove(t: WebGLTexture | null | undefined): void;
  /** Number of live textures. */
  count(): number;
  /** Forgets all textures, after a context loss. */
  reset(): void;
}

export function createTexturePool(gl: WebGL2RenderingContext): TexturePool {
  const live = new Set<WebGLTexture>();
  return {
    gl,
    create() {
      const t = gl.createTexture()!;
      live.add(t);
      return t;
    },
    remove(t) {
      if (t && live.delete(t)) gl.deleteTexture(t);
    },
    count: () => live.size,
    reset() {
      live.clear();
    },
  };
}

/** Releases the CPU copy of a decoded image. */
export function release(img: Decoded): void {
  if ('close' in img) img.close();
}

/**
 * Uploads an image to a 2D texture.
 * With `mip`, builds mipmaps and uses trilinear and (up to 4×) anisotropic filtering.
 */
export function upload2D(
  gl: WebGL2RenderingContext,
  tex: WebGLTexture,
  img: TexImageSource,
  mip: boolean,
  repeat?: boolean,
): void {
  const T = gl.TEXTURE_2D;
  gl.bindTexture(T, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  params(gl, T, mip, repeat);
}

/** Sets filtering and wrapping on the bound texture. */
export function params(
  gl: WebGL2RenderingContext,
  T: GLenum,
  mip: boolean,
  repeat?: boolean,
): void {
  if (mip) gl.generateMipmap(T);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const ext = mip && gl.getExtension('EXT_texture_filter_anisotropic');
  if (ext) gl.texParameterf(T, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
}
