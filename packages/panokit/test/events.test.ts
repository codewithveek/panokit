import { describe, expect, it, vi } from 'vitest';
import { createEmitter } from '../src/core/events/emitter';
import {
  errorDetail,
  panokitError,
  toErrorDetail,
  type ErrorCode,
} from '../src/core/events/panokit-error';

interface Events {
  a: { n: number };
  c: { n: number; preventDefault?: () => void; defaultPrevented?: boolean };
}

describe('emitter', () => {
  it('calls listeners in order and unsubscribes', () => {
    const e = createEmitter<Events>();
    const calls: string[] = [];
    const off1 = e.on('a', (d) => calls.push('1:' + d.n));
    e.on('a', (d) => calls.push('2:' + d.n));
    expect(e.has('a')).toBe(true);
    expect(e.has('c')).toBe(false);
    e.emit('a', { n: 1 });
    off1();
    e.emit('a', { n: 2 });
    expect(calls).toEqual(['1:1', '2:1', '2:2']);
    e.clear();
    expect(e.has('a')).toBe(false);
    expect(e.emit('a', { n: 3 })).toBe(true);
  });

  it('lets listeners cancel a cancelable event', () => {
    const e = createEmitter<Events>();
    e.on('c', (d) => d.preventDefault?.());
    expect(e.emit('c', { n: 1 }, true)).toBe(false);
    expect(e.emit('c', { n: 1 })).toBe(true);
  });

  it('keeps going when a listener throws', () => {
    const onError = vi.fn();
    const e = createEmitter<Events>(onError);
    const after = vi.fn();
    e.on('a', () => {
      throw new Error('boom');
    });
    e.on('a', after);
    expect(() => e.emit('a', { n: 1 })).not.toThrow();
    expect(after).toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }));
    // Without a handler the error is swallowed.
    const quiet = createEmitter<Events>();
    quiet.on('a', () => {
      throw new Error('x');
    });
    expect(() => quiet.emit('a', { n: 1 })).not.toThrow();
  });

  it('lets a listener remove itself while the event runs', () => {
    const e = createEmitter<Events>();
    const seen: number[] = [];
    const off = e.on('a', () => {
      seen.push(1);
      off();
    });
    e.on('a', () => seen.push(2));
    e.emit('a', { n: 0 });
    e.emit('a', { n: 0 });
    expect(seen).toEqual([1, 2, 2]);
  });
});

describe('errors', () => {
  it.each<[ErrorCode, boolean]>([
    ['WEBGL_UNAVAILABLE', false],
    ['CONTEXT_LOST', true],
    ['TOUR_FETCH_FAILED', true],
    ['TOUR_INVALID', false],
    ['SCENE_NOT_FOUND', true],
    ['IMAGE_LOAD_FAILED', true],
    ['CORS_BLOCKED', false],
    ['TEXTURE_DOWNSCALED', true],
    ['PLUGIN_FAILED', true],
  ])('%s is recoverable: %s', (code, recoverable) => {
    expect(errorDetail(code, 'm').recoverable).toBe(recoverable);
  });

  it('adds the URL only when there is one', () => {
    expect(errorDetail('IMAGE_LOAD_FAILED', 'm', 'https://x/a.jpg')).toEqual({
      code: 'IMAGE_LOAD_FAILED',
      message: 'm',
      recoverable: true,
      url: 'https://x/a.jpg',
    });
    expect('url' in errorDetail('SCENE_NOT_FOUND', 'm')).toBe(false);
  });

  it('turns thrown values into details', () => {
    const err = panokitError('CORS_BLOCKED', 'blocked', 'https://x/a.jpg');
    expect(err).toBeInstanceOf(Error);
    expect(toErrorDetail(err, 'IMAGE_LOAD_FAILED')).toEqual({
      code: 'CORS_BLOCKED',
      message: 'blocked',
      recoverable: false,
      url: 'https://x/a.jpg',
    });
    expect(toErrorDetail(new TypeError('fail'), 'PLUGIN_FAILED')).toMatchObject({
      code: 'PLUGIN_FAILED',
      message: 'fail',
    });
    expect(toErrorDetail('oops', 'IMAGE_LOAD_FAILED').message).toBe('oops');
  });
});
