// @vitest-environment jsdom
import { Blob as NodeBlob } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import {
  attachPanZoom, attachmentBounds, createPixiApp, fixNoScaleYDown, guardClippingSlot, loadSpineAtlas, loadTexture, playOnce, mappedSourcePixelScale, percentileScale, readSkeletonFile, zoomAt,
  type Transformable,
} from '../src/spine';

function root(): Transformable {
  const r = {
    scale: { x: 1, y: 1, set(x: number, y = x) { r.scale.x = x; r.scale.y = y; } },
    position: { x: 0, y: 0, set(x: number, y: number) { r.position.x = x; r.position.y = y; } },
  };
  return r;
}

describe('zoomAt', () => {
  it('keeps the point under the cursor fixed', () => {
    const r = root();
    r.position.set(100, 50);
    zoomAt(r, 2, 120, 70);
    expect(r.scale.x).toBe(2);
    expect(r.position).toMatchObject({ x: 80, y: 30 });
  });
});

describe('attachPanZoom', () => {
  it('zooms on wheel and reports every transform', () => {
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => ({ left: 10, top: 20 } as DOMRect);
    const r = root();
    const onTransform = vi.fn();
    const detach = attachPanZoom(canvas, r, { onTransform });
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, clientX: 10, clientY: 20, cancelable: true }));
    expect(r.scale.x).toBeCloseTo(1.1);
    expect(onTransform).toHaveBeenCalledTimes(1);
    detach();
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -1 }));
    expect(onTransform).toHaveBeenCalledTimes(1);
  });

  it('respects the zoom gate', () => {
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0 } as DOMRect);
    const r = root();
    attachPanZoom(canvas, r, { zoomEnabled: () => false });
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, cancelable: true }));
    expect(r.scale.x).toBe(1);
  });
});

describe('pixel scale', () => {
  it('measures a 1:1 mapped quad as scale 1 and a doubled one as 2', () => {
    const uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    const verts = [0, 0, 64, 0, 64, 64, 0, 64];
    const idx = [0, 1, 2, 0, 2, 3];
    const id = { a: 1, b: 0, c: 0, d: 1 };
    expect(mappedSourcePixelScale(verts, uvs, idx, 64, 64, id)).toBeCloseTo(1);
    expect(mappedSourcePixelScale(verts, uvs, idx, 64, 64, { a: 2, b: 0, c: 0, d: 2 })).toBeCloseTo(2);
  });

  it('percentileScale ignores high outliers', () => {
    expect(percentileScale([])).toBeNull();
    expect(percentileScale([1, 1.1, 1.2, 9, 30, 1.05, 1.15, 1.3, 1.25, 1.02, 50])).toBe(1.02);
  });
});

describe('spine loading with injected modules', () => {
  // jsdom's Blob lacks text()/arrayBuffer(); browsers and Node have them.
  const blob = (part: string | Uint8Array) => new NodeBlob([part]) as unknown as Blob;
  const files = new Map<string, Blob>([
    ['rig.atlas', blob('atlas text')],
    ['rig.json', blob('{"a":1}')],
    ['rig.skel', blob(new Uint8Array([1, 2, 3]))],
    ['p0.png', blob('png')],
    ['p0_alt.png', blob('png2')],
  ]);
  const loaded: unknown[] = [];
  const PIXI = { Assets: { load: vi.fn(async (o: unknown) => { loaded.push(o); return { source: 'src' }; }) } };
  class TextureAtlas {
    pages = [{ name: 'p0.png', pma: true, texture: null as unknown, setTexture(t: unknown) { this.texture = t; } }];
    constructor(readonly text: string) {}
  }
  const spine = {
    TextureAtlas,
    SpineTexture: { from: (s: unknown) => ({ wrapped: s }) },
    AtlasAttachmentLoader: class { constructor(readonly atlas: unknown) {} },
    SkeletonJson: class { scale = 1; constructor(readonly l: unknown) {} readSkeletonData(j: unknown) { return { kind: 'json', j, scale: this.scale }; } },
    SkeletonBinary: class { scale = 1; constructor(readonly l: unknown) {} readSkeletonData(b: Uint8Array) { return { kind: 'bin', n: b.length, scale: this.scale }; } },
  };
  URL.createObjectURL = vi.fn((b: Blob) => `blob:${(b as Blob).size}`);

  it('loads atlas pages with alpha mode and overrides', async () => {
    const atlas = await loadSpineAtlas({ PIXI, spine, name: 'rig', files, atlasName: 'rig.atlas', overrides: { 'p0.png': 'p0_alt.png' } });
    expect(atlas.text).toBe('atlas text');
    expect(atlas.pages[0].texture).toEqual({ wrapped: 'src' });
    expect(loaded[0]).toMatchObject({ loadParser: 'loadTextures', data: { alphaMode: 'premultiplied-alpha' }, src: 'blob:4' });
  });

  it('picks JSON or binary skeleton parsing and applies scale', async () => {
    const atlas = new TextureAtlas('');
    expect(await readSkeletonFile({ spine, atlas }, files, 'rig.json')).toEqual({ kind: 'json', j: { a: 1 }, scale: 1 });
    expect(await readSkeletonFile({ spine, atlas, scale: 0.5 }, files, 'rig.skel')).toEqual({ kind: 'bin', n: 3, scale: 0.5 });
  });
});

describe('loadTexture', () => {
  it('shrinks an image over the GPU texture limit once, keeping its alpha mode', async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ MAX_TEXTURE_SIZE: 3379, getParameter: () => 4096, getExtension: () => null } as never);
    const create = vi.fn(async (_: unknown, o: ImageBitmapOptions) => ({ width: o.resizeWidth, height: o.resizeHeight }));
    vi.stubGlobal('createImageBitmap', create);
    const make = (width: number, height: number, alphaMode: string) => ({
      source: { resource: { width, height, close: vi.fn() }, alphaMode, update: vi.fn() },
    });
    const files = new Map([['a.png', new NodeBlob(['a']) as unknown as Blob]]);
    const load = (texture: unknown) => loadTexture({ Assets: { load: async () => texture } }, 'big', files, 'a.png');

    const big = make(8192, 4096, 'premultiplied-alpha');
    await Promise.all([load(big), load(big)]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1]).toMatchObject({ resizeWidth: 4096, resizeHeight: 2048, premultiplyAlpha: 'none' });
    expect(big.source.resource).toMatchObject({ width: 4096, height: 2048 });
    expect(big.source.update).toHaveBeenCalledTimes(1);

    const fits = make(4096, 4096, 'premultiply-alpha-on-upload');
    await load(fits);
    expect(create).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    getContext.mockRestore();
  });
});

describe('createPixiApp', () => {
  it('destroys and returns null when cancelled during init', async () => {
    const destroy = vi.fn();
    class Application { init = async () => {}; destroy = destroy; canvas = document.createElement('canvas'); resize() {} }
    const host = document.createElement('div');
    expect(await createPixiApp({ PIXI: { Application }, host, cancelled: () => true })).toBeNull();
    expect(destroy).toHaveBeenCalledWith(true);
    const handle = await createPixiApp({ PIXI: { Application }, host });
    expect(host.firstChild).toBe(handle!.app.canvas);
    handle!.dispose();
    handle!.dispose();
    expect(destroy).toHaveBeenCalledTimes(2);
  });
});

describe('guardClippingSlot', () => {
  const renderer = (attachment: unknown) => ({
    currentClippingSlot: { slot: { attachment } } as { slot: { attachment: any } } | undefined,
    updateAndSetPixiMask(..._args: unknown[]) {
      if (this.currentClippingSlot) void this.currentClippingSlot.slot.attachment.endSlot;
    },
    transformAttachments() {},
  });

  it.each([null, {}, { name: 'region' }])('drops a stale clip for %j', (attachment) => {
    const spine = renderer(attachment);
    guardClippingSlot(spine);
    expect(() => spine.updateAndSetPixiMask({}, false)).not.toThrow();
    expect(spine.currentClippingSlot).toBeUndefined();
  });

  it('keeps an active clipping attachment', () => {
    const clipping = { endSlot: { name: 'end' }, worldVerticesLength: 8 };
    const spine = renderer(clipping);
    guardClippingSlot(spine);
    spine.updateAndSetPixiMask({}, false);
    expect(spine.currentClippingSlot?.slot.attachment).toBe(clipping);
  });

  it('starts every frame with no clip', () => {
    const spine = renderer({ endSlot: {} });
    guardClippingSlot(spine);
    spine.transformAttachments();
    expect(spine.currentClippingSlot).toBeUndefined();
  });
});

describe('playOnce', () => {
  it('resolves on complete and on interrupt', async () => {
    const entries: any[] = [];
    const spine = { state: { setAnimation: () => { const e: any = {}; entries.push(e); return e; } } };
    const done = playOnce(spine, 0, 'a');
    entries[0].listener.complete();
    await expect(done).resolves.toBeUndefined();
    const cut = playOnce(spine, 0, 'b');
    entries[1].listener.interrupt();
    await expect(cut).resolves.toBeUndefined();
  });
});

describe('attachmentBounds', () => {
  class Region { computeWorldVertices(_s: unknown, v: number[]) { v.splice(0, 8, 0, 0, 4, 0, 4, 2, 0, 2); } }
  class Mesh {}
  it('spans drawn regions and is empty with none', () => {
    const spineModule = { RegionAttachment: Region, MeshAttachment: Mesh };
    const slot = (a: unknown) => ({ getAttachment: () => a });
    expect(attachmentBounds({ skeleton: { drawOrder: [slot(new Region()), slot(null)] } }, spineModule))
      .toEqual({ x: 0, y: 0, width: 4, height: 2 });
    expect(attachmentBounds({ skeleton: { drawOrder: [] } }, spineModule)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe('fixNoScaleYDown', () => {
  const makeModule = () => {
    const seen: { yDown: boolean; c: number; parentC: number; worldY: number }[] = [];
    class Bone {
      inherit = 0; c = 2; d = 3; worldY = 5;
      parent: any = { c: 7, d: 11, worldY: 13 };
      updateAppliedTransform() { seen.push({ yDown: mod.Skeleton.yDown, c: this.c, parentC: this.parent.c, worldY: this.worldY }); }
    }
    const mod = { Bone, Skeleton: { yDown: true }, Inherit: { OnlyTranslation: 1, NoScale: 3, NoScaleOrReflection: 4 } };
    return { mod, seen };
  };

  it('decomposes noScale bones in y-up space and restores everything', () => {
    const { mod, seen } = makeModule();
    fixNoScaleYDown(mod);
    fixNoScaleYDown(mod);
    const bone = new mod.Bone();
    bone.inherit = 3;
    bone.updateAppliedTransform();
    expect(seen).toEqual([{ yDown: false, c: -2, parentC: -7, worldY: -5 }]);
    expect([bone.c, bone.d, bone.worldY, bone.parent.c, bone.parent.d, bone.parent.worldY]).toEqual([2, 3, 5, 7, 11, 13]);
    expect(mod.Skeleton.yDown).toBe(true);
  });

  it('decomposes onlyTranslation bones in y-up space', () => {
    const { mod, seen } = makeModule();
    fixNoScaleYDown(mod);
    const bone = new mod.Bone();
    bone.inherit = 1;
    bone.updateAppliedTransform();
    expect(seen).toEqual([{ yDown: false, c: -2, parentC: -7, worldY: -5 }]);
    expect([bone.c, bone.d, bone.worldY]).toEqual([2, 3, 5]);
  });

  it('leaves other bones and y-up skeletons alone', () => {
    const { mod, seen } = makeModule();
    fixNoScaleYDown(mod);
    new mod.Bone().updateAppliedTransform();
    mod.Skeleton.yDown = false;
    const ns = new mod.Bone();
    ns.inherit = 4;
    ns.updateAppliedTransform();
    expect(seen.map((s) => [s.yDown, s.c])).toEqual([[true, 2], [false, 2]]);
  });
});
