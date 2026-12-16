// 1 × 1 images, to find out which formats the browser decodes.
const SAMPLES: Record<string, string> = {
  avif: 'data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAABwAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAkbWRhdBIACgc4AAaQENBpMg8ZQmMEw88880EgAJBAzeg=',
  webp: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQwAIWsP+BiOh/AAA=',
};

const known: Record<string, Promise<boolean>> = {};

/** True if the browser can decode `format`. JPEG and PNG always can. */
export function canDecode(format: string): Promise<boolean> {
  const uri = SAMPLES[format];
  if (!uri) return Promise.resolve(true);
  return (known[format] ||= new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.width > 0);
    img.onerror = () => resolve(false);
    img.src = uri;
  }));
}

/** The first format in the list that the browser can decode. */
export async function pickFormat(formats: readonly string[]): Promise<string> {
  for (const f of formats) if (await canDecode(f)) return f;
  return formats[formats.length - 1] || 'jpg';
}
