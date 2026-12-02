import { describe, expect, it } from 'vitest';
import { binarySkeletonVersion, isSpine41, readSkeletonBinary41, upgradeSkeletonJson41 } from '../src/spine41';

class Writer {
  bytes: number[] = [];
  int(v: number) { do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; this.bytes.push(b); } while (v); return this; }
  str(s: string) { this.int(s.length + 1); for (const c of s) this.bytes.push(c.charCodeAt(0)); return this; }
  float(v: number) { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v); this.bytes.push(...new Uint8Array(d.buffer)); return this; }
  i32(v: number) { const d = new DataView(new ArrayBuffer(4)); d.setInt32(0, v); this.bytes.push(...new Uint8Array(d.buffer)); return this; }
  bool(v: boolean) { this.bytes.push(v ? 1 : 0); return this; }
  done() { return new Uint8Array(this.bytes); }
}

function skeleton41(): Uint8Array {
  const w = new Writer().i32(0x1234).i32(0x5678).str('4.1.24').float(0).float(0).float(100).float(200).bool(false);
  w.int(0);
  w.int(2);
  w.str('root').float(0).float(0).float(0).float(1).float(1).float(0).float(0).float(0).int(0).bool(false);
  w.str('arm').int(0).float(45).float(10).float(-5).float(1).float(1).float(0).float(0).float(30).int(3).bool(false);
  w.int(0).int(0).int(0).int(0);
  w.int(0).int(0);
  w.int(0);
  w.int(1).str('wave').int(1).int(0);
  w.int(1).int(1).int(1).int(0).int(2).int(0).float(0).float(0).float(1).float(90).int(0);
  w.int(0).int(0).int(0).int(0).int(0).int(0);
  return w.done();
}

class Timeline {
  frames: number[];
  constructor(public frameCount: number, public bezierCount: number, public index: number) { this.frames = new Array(frameCount * 2); }
  getFrameCount() { return this.frameCount; }
  setFrame(frame: number, time: number, value: number) { this.frames[frame * 2] = time; this.frames[frame * 2 + 1] = value; }
  setStepped() {}
  getDuration() { return this.frames[this.frames.length - 2]; }
}

const spine = {
  SkeletonData: class { bones: any[] = []; slots: any[] = []; skins: any[] = []; events: any[] = []; animations: any[] = []; ikConstraints = []; transformConstraints = []; pathConstraints = []; [k: string]: any },
  BoneData: class { [k: string]: any; constructor(public index: number, public name: string, public parent: any) {} },
  Animation: class { constructor(public name: string, public timelines: any[], public duration: number) {} },
  RotateTimeline: Timeline,
  Color: { rgba8888ToColor() {} },
  Utils: {},
};

describe('spine 4.1 support', () => {
  it('reads the version from a binary header', () => {
    expect(binarySkeletonVersion(skeleton41())).toBe('4.1.24');
    expect(binarySkeletonVersion(new Uint8Array(4))).toBeNull();
    expect(isSpine41('4.1.24')).toBe(true);
    expect(isSpine41('4.2.43')).toBe(false);
  });

  it('builds bones and timelines with the classes it is given', () => {
    const data = readSkeletonBinary41(spine, {}, 2, skeleton41());
    expect(data.version).toBe('4.1.24');
    expect(data.hash).toBe('56781234');
    expect(data.bones.map((b: any) => [b.name, b.parent?.name ?? null, b.x, b.y, b.length, b.inherit]))
      .toEqual([['root', null, 0, 0, 0, 0], ['arm', 'root', 20, -10, 60, 3]]);
    expect(data.animations[0].name).toBe('wave');
    expect(data.animations[0].timelines[0].frames).toEqual([0, 0, 1, 90]);
    expect(data.animations[0].duration).toBe(1);
  });

  it('renames the 4.1 bone transform key for the 4.2 JSON reader', () => {
    const json = upgradeSkeletonJson41({ bones: [{ name: 'a', transform: 'noScale' }, { name: 'b' }] });
    expect(json.bones).toEqual([{ name: 'a', inherit: 'noScale' }, { name: 'b' }]);
  });
});
