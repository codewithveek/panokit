/** Error codes the viewer reports through the `error` event. */
export type ErrorCode =
  | 'WEBGL_UNAVAILABLE'
  | 'CONTEXT_LOST'
  | 'TOUR_FETCH_FAILED'
  | 'TOUR_INVALID'
  | 'SCENE_NOT_FOUND'
  | 'IMAGE_LOAD_FAILED'
  | 'CORS_BLOCKED'
  | 'TEXTURE_DOWNSCALED'
  | 'PLUGIN_FAILED';

/** The detail of an `error` event. */
export interface PanokitErrorDetail {
  code: ErrorCode;
  message: string;
  recoverable: boolean;
  url?: string;
}

/** Builds the detail for an `error` event. Only three codes leave the viewer unable to go on. */
export function errorDetail(code: ErrorCode, message: string, url?: string): PanokitErrorDetail {
  const d: PanokitErrorDetail = {
    code,
    message,
    recoverable: !/WEBGL|INVALID|CORS/.test(code),
  };
  if (url) d.url = url;
  return d;
}

/** An error thrown inside the engine: an `Error` with a code and URL. */
export function panokitError(code: ErrorCode, message: string, url?: string): Error {
  return Object.assign(new Error(message), { code, url });
}

/** Turns anything thrown into an error detail with the given fallback code. */
export function toErrorDetail(err: unknown, fallback: ErrorCode): PanokitErrorDetail {
  const e = err as Partial<PanokitErrorDetail> | undefined;
  return errorDetail(e?.code || fallback, e?.message || String(err), e?.url);
}
