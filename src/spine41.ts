// Port of the Spine 4.1 SkeletonBinary reader (Spine Runtimes License, Esoteric Software) onto the 4.2 classes the site passes in.
type SpineModule = any;

const CURVE_STEPPED = 1;
const CURVE_BEZIER = 2;

class BinaryInput {
  strings: string[] = [];
  index = 0;
  private view: DataView;

  constructor(data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  readByte(): number { return this.view.getInt8(this.index++); }
  readUnsignedByte(): number { return this.view.getUint8(this.index++); }
  readShort(): number { const v = this.view.getInt16(this.index); this.index += 2; return v; }
  readInt32(): number { const v = this.view.getInt32(this.index); this.index += 4; return v; }
  readFloat(): number { const v = this.view.getFloat32(this.index); this.index += 4; return v; }
  readBoolean(): boolean { return this.readByte() !== 0; }

  readInt(optimizePositive: boolean): number {
    let b = this.readByte();
    let result = b & 0x7f;
    for (let shift = 7; (b & 0x80) !== 0 && shift <= 28; shift += 7) {
      b = this.readByte();
      result |= (b & 0x7f) << shift;
    }
    return optimizePositive ? result : ((result >>> 1) ^ -(result & 1));
  }

  readString(): string | null {
    let byteCount = this.readInt(true);
    if (byteCount === 0) return null;
    if (byteCount === 1) return '';
    byteCount--;
    let chars = '';
    for (let i = 0; i < byteCount;) {
      const b = this.readUnsignedByte();
      switch (b >> 4) {
        case 12:
        case 13:
          chars += String.fromCharCode(((b & 0x1f) << 6) | (this.readByte() & 0x3f));
          i += 2;
          break;
        case 14:
          chars += String.fromCharCode(((b & 0x0f) << 12) | ((this.readByte() & 0x3f) << 6) | (this.readByte() & 0x3f));
          i += 3;
          break;
        default:
          chars += String.fromCharCode(b);
          i++;
      }
    }
    return chars;
  }

  readStringRef(): string | null {
    const index = this.readInt(true);
    return index === 0 ? null : this.strings[index - 1];
  }
}

// Version string of a binary skeleton, or null when the header is not readable.
export function binarySkeletonVersion(bytes: Uint8Array): string | null {
  try {
    const input = new BinaryInput(bytes);
    input.index = 8;
    const version = input.readString();
    return version && /^\d+\.\d+/.test(version) ? version : null;
  } catch {
    return null;
  }
}

export function isSpine41(version: string | null | undefined): boolean {
  return !!version && /^4\.[01]\./.test(version);
}

// 4.1 JSON differs from 4.2 only in the bone inherit key that the 4.2 reader understands.
export function upgradeSkeletonJson41(json: any): any {
  for (const bone of json?.bones ?? []) {
    if (bone.transform !== undefined && bone.inherit === undefined) {
      bone.inherit = bone.transform;
      delete bone.transform;
    }
  }
  return json;
}

// spine-core 4.2 does not export Sequence; this mirrors it, with ids far above the runtime's own counter.
class Sequence41 {
  static nextId = 1 << 20;
  id = Sequence41.nextId++;
  regions: any[];
  start = 0;
  digits = 0;
  setupIndex = 0;

  constructor(count: number) {
    this.regions = new Array(count);
  }

  copy(): Sequence41 {
    const copy = new Sequence41(this.regions.length);
    for (let i = 0; i < this.regions.length; i++) copy.regions[i] = this.regions[i];
    copy.start = this.start;
    copy.digits = this.digits;
    copy.setupIndex = this.setupIndex;
    return copy;
  }

  apply(slot: any, attachment: any): void {
    let index = slot.sequenceIndex;
    if (index === -1) index = this.setupIndex;
    if (index >= this.regions.length) index = this.regions.length - 1;
    const region = this.regions[index];
    if (attachment.region !== region) {
      attachment.region = region;
      attachment.updateRegion();
    }
  }

  getPath(basePath: string, index: number): string {
    const frame = (this.start + index).toString();
    return basePath + '0'.repeat(Math.max(0, this.digits - frame.length)) + frame;
  }
}

interface Vertices { bones: number[] | null; vertices: number[] | Float32Array }
interface LinkedMesh { mesh: any; skin: string | null; slotIndex: number; parent: string | null; inheritTimeline: boolean }

export function readSkeletonBinary41(spine: SpineModule, attachmentLoader: any, scale: number, bytes: Uint8Array): any {
  const { Color, Utils } = spine;
  const linkedMeshes: LinkedMesh[] = [];
  const input = new BinaryInput(bytes);
  const skeletonData = new spine.SkeletonData();
  skeletonData.name = '';
  const lowHash = input.readInt32();
  const highHash = input.readInt32();
  skeletonData.hash = highHash === 0 && lowHash === 0 ? null : highHash.toString(16) + lowHash.toString(16);
  skeletonData.version = input.readString();
  skeletonData.x = input.readFloat();
  skeletonData.y = input.readFloat();
  skeletonData.width = input.readFloat();
  skeletonData.height = input.readFloat();
  const nonessential = input.readBoolean();
  if (nonessential) {
    skeletonData.fps = input.readFloat();
    skeletonData.imagesPath = input.readString();
    skeletonData.audioPath = input.readString();
  }

  let n = input.readInt(true);
  for (let i = 0; i < n; i++) input.strings.push(input.readString()!);

  n = input.readInt(true);
  for (let i = 0; i < n; i++) {
    const name = input.readString()!;
    const parent = i === 0 ? null : skeletonData.bones[input.readInt(true)];
    const data = new spine.BoneData(i, name, parent);
    data.rotation = input.readFloat();
    data.x = input.readFloat() * scale;
    data.y = input.readFloat() * scale;
    data.scaleX = input.readFloat();
    data.scaleY = input.readFloat();
    data.shearX = input.readFloat();
    data.shearY = input.readFloat();
    data.length = input.readFloat() * scale;
    data.inherit = input.readInt(true);
    data.skinRequired = input.readBoolean();
    if (nonessential) Color.rgba8888ToColor(data.color, input.readInt32());
    skeletonData.bones.push(data);
  }

  n = input.readInt(true);
  for (let i = 0; i < n; i++) {
    const slotName = input.readString()!;
    const data = new spine.SlotData(i, slotName, skeletonData.bones[input.readInt(true)]);
    Color.rgba8888ToColor(data.color, input.readInt32());
    const darkColor = input.readInt32();
    if (darkColor !== -1) Color.rgb888ToColor(data.darkColor = new Color(), darkColor);
    data.attachmentName = input.readStringRef();
    data.blendMode = input.readInt(true);
    skeletonData.slots.push(data);
  }

  n = input.readInt(true);
  for (let i = 0; i < n; i++) {
    const data = new spine.IkConstraintData(input.readString());
    data.order = input.readInt(true);
    data.skinRequired = input.readBoolean();
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) data.bones.push(skeletonData.bones[input.readInt(true)]);
    data.target = skeletonData.bones[input.readInt(true)];
    data.mix = input.readFloat();
    data.softness = input.readFloat() * scale;
    data.bendDirection = input.readByte();
    data.compress = input.readBoolean();
    data.stretch = input.readBoolean();
    data.uniform = input.readBoolean();
    skeletonData.ikConstraints.push(data);
  }

  n = input.readInt(true);
  for (let i = 0; i < n; i++) {
    const data = new spine.TransformConstraintData(input.readString());
    data.order = input.readInt(true);
    data.skinRequired = input.readBoolean();
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) data.bones.push(skeletonData.bones[input.readInt(true)]);
    data.target = skeletonData.bones[input.readInt(true)];
    data.local = input.readBoolean();
    data.relative = input.readBoolean();
    data.offsetRotation = input.readFloat();
    data.offsetX = input.readFloat() * scale;
    data.offsetY = input.readFloat() * scale;
    data.offsetScaleX = input.readFloat();
    data.offsetScaleY = input.readFloat();
    data.offsetShearY = input.readFloat();
    data.mixRotate = input.readFloat();
    data.mixX = input.readFloat();
    data.mixY = input.readFloat();
    data.mixScaleX = input.readFloat();
    data.mixScaleY = input.readFloat();
    data.mixShearY = input.readFloat();
    skeletonData.transformConstraints.push(data);
  }

  const { PositionMode, SpacingMode } = spine;
  n = input.readInt(true);
  for (let i = 0; i < n; i++) {
    const data = new spine.PathConstraintData(input.readString());
    data.order = input.readInt(true);
    data.skinRequired = input.readBoolean();
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) data.bones.push(skeletonData.bones[input.readInt(true)]);
    data.target = skeletonData.slots[input.readInt(true)];
    data.positionMode = input.readInt(true);
    data.spacingMode = input.readInt(true);
    data.rotateMode = input.readInt(true);
    data.offsetRotation = input.readFloat();
    data.position = input.readFloat();
    if (data.positionMode === PositionMode.Fixed) data.position *= scale;
    data.spacing = input.readFloat();
    if (data.spacingMode === SpacingMode.Length || data.spacingMode === SpacingMode.Fixed) data.spacing *= scale;
    data.mixRotate = input.readFloat();
    data.mixX = input.readFloat();
    data.mixY = input.readFloat();
    skeletonData.pathConstraints.push(data);
  }

  const readFloatArray = (count: number, s: number): number[] => {
    const array = new Array<number>(count);
    for (let i = 0; i < count; i++) array[i] = input.readFloat() * s;
    return array;
  };
  const readShortArray = (): number[] => {
    const count = input.readInt(true);
    const array = new Array<number>(count);
    for (let i = 0; i < count; i++) array[i] = input.readShort();
    return array;
  };
  const readVertices = (vertexCount: number): Vertices => {
    if (!input.readBoolean()) return { bones: null, vertices: readFloatArray(vertexCount << 1, scale) };
    const weights: number[] = [];
    const bones: number[] = [];
    for (let i = 0; i < vertexCount; i++) {
      const boneCount = input.readInt(true);
      bones.push(boneCount);
      for (let ii = 0; ii < boneCount; ii++) {
        bones.push(input.readInt(true));
        weights.push(input.readFloat() * scale, input.readFloat() * scale, input.readFloat());
      }
    }
    return { bones, vertices: Utils.toFloatArray(weights) };
  };
  const readSequence = (): any => {
    if (!input.readBoolean()) return null;
    const sequence = new (spine.Sequence ?? Sequence41)(input.readInt(true));
    sequence.start = input.readInt(true);
    sequence.digits = input.readInt(true);
    sequence.setupIndex = input.readInt(true);
    return sequence;
  };

  const readAttachment = (skin: any, slotIndex: number, attachmentName: string): any => {
    const name = input.readStringRef() ?? attachmentName;
    switch (input.readByte()) {
      case 0: {
        let path = input.readStringRef();
        const rotation = input.readFloat();
        const x = input.readFloat();
        const y = input.readFloat();
        const scaleX = input.readFloat();
        const scaleY = input.readFloat();
        const width = input.readFloat();
        const height = input.readFloat();
        const color = input.readInt32();
        const sequence = readSequence();
        if (!path) path = name;
        const region = attachmentLoader.newRegionAttachment(skin, name, path, sequence);
        if (!region) return null;
        region.path = path;
        region.x = x * scale;
        region.y = y * scale;
        region.scaleX = scaleX;
        region.scaleY = scaleY;
        region.rotation = rotation;
        region.width = width * scale;
        region.height = height * scale;
        Color.rgba8888ToColor(region.color, color);
        region.sequence = sequence;
        if (sequence == null) region.updateRegion();
        return region;
      }
      case 1: {
        const vertexCount = input.readInt(true);
        const vertices = readVertices(vertexCount);
        const color = nonessential ? input.readInt32() : 0;
        const box = attachmentLoader.newBoundingBoxAttachment(skin, name);
        if (!box) return null;
        box.worldVerticesLength = vertexCount << 1;
        box.vertices = vertices.vertices;
        box.bones = vertices.bones;
        if (nonessential) Color.rgba8888ToColor(box.color, color);
        return box;
      }
      case 2: {
        let path = input.readStringRef();
        const color = input.readInt32();
        const vertexCount = input.readInt(true);
        const uvs = readFloatArray(vertexCount << 1, 1);
        const triangles = readShortArray();
        const vertices = readVertices(vertexCount);
        const hullLength = input.readInt(true);
        const sequence = readSequence();
        let edges: number[] = [];
        let width = 0, height = 0;
        if (nonessential) {
          edges = readShortArray();
          width = input.readFloat();
          height = input.readFloat();
        }
        if (!path) path = name;
        const mesh = attachmentLoader.newMeshAttachment(skin, name, path, sequence);
        if (!mesh) return null;
        mesh.path = path;
        Color.rgba8888ToColor(mesh.color, color);
        mesh.bones = vertices.bones;
        mesh.vertices = vertices.vertices;
        mesh.worldVerticesLength = vertexCount << 1;
        mesh.triangles = triangles;
        mesh.regionUVs = uvs;
        if (sequence == null) mesh.updateRegion();
        mesh.hullLength = hullLength << 1;
        mesh.sequence = sequence;
        if (nonessential) {
          mesh.edges = edges;
          mesh.width = width * scale;
          mesh.height = height * scale;
        }
        return mesh;
      }
      case 3: {
        let path = input.readStringRef();
        const color = input.readInt32();
        const skinName = input.readStringRef();
        const parent = input.readStringRef();
        const inheritTimeline = input.readBoolean();
        const sequence = readSequence();
        let width = 0, height = 0;
        if (nonessential) {
          width = input.readFloat();
          height = input.readFloat();
        }
        if (!path) path = name;
        const mesh = attachmentLoader.newMeshAttachment(skin, name, path, sequence);
        if (!mesh) return null;
        mesh.path = path;
        Color.rgba8888ToColor(mesh.color, color);
        mesh.sequence = sequence;
        if (nonessential) {
          mesh.width = width * scale;
          mesh.height = height * scale;
        }
        linkedMeshes.push({ mesh, skin: skinName, slotIndex, parent, inheritTimeline });
        return mesh;
      }
      case 4: {
        const closed = input.readBoolean();
        const constantSpeed = input.readBoolean();
        const vertexCount = input.readInt(true);
        const vertices = readVertices(vertexCount);
        const lengths = readFloatArray(vertexCount / 3, scale);
        const color = nonessential ? input.readInt32() : 0;
        const path = attachmentLoader.newPathAttachment(skin, name);
        if (!path) return null;
        path.closed = closed;
        path.constantSpeed = constantSpeed;
        path.worldVerticesLength = vertexCount << 1;
        path.vertices = vertices.vertices;
        path.bones = vertices.bones;
        path.lengths = lengths;
        if (nonessential) Color.rgba8888ToColor(path.color, color);
        return path;
      }
      case 5: {
        const rotation = input.readFloat();
        const x = input.readFloat();
        const y = input.readFloat();
        const color = nonessential ? input.readInt32() : 0;
        const point = attachmentLoader.newPointAttachment(skin, name);
        if (!point) return null;
        point.x = x * scale;
        point.y = y * scale;
        point.rotation = rotation;
        if (nonessential) Color.rgba8888ToColor(point.color, color);
        return point;
      }
      case 6: {
        const endSlotIndex = input.readInt(true);
        const vertexCount = input.readInt(true);
        const vertices = readVertices(vertexCount);
        const color = nonessential ? input.readInt32() : 0;
        const clip = attachmentLoader.newClippingAttachment(skin, name);
        if (!clip) return null;
        clip.endSlot = skeletonData.slots[endSlotIndex];
        clip.worldVerticesLength = vertexCount << 1;
        clip.vertices = vertices.vertices;
        clip.bones = vertices.bones;
        if (nonessential) Color.rgba8888ToColor(clip.color, color);
        return clip;
      }
    }
    return null;
  };

  const readSkin = (defaultSkin: boolean): any => {
    let skin: any;
    let slotCount: number;
    if (defaultSkin) {
      slotCount = input.readInt(true);
      if (slotCount === 0) return null;
      skin = new spine.Skin('default');
    } else {
      skin = new spine.Skin(input.readStringRef());
      skin.bones.length = input.readInt(true);
      for (let i = 0; i < skin.bones.length; i++) skin.bones[i] = skeletonData.bones[input.readInt(true)];
      for (let i = 0, c = input.readInt(true); i < c; i++) skin.constraints.push(skeletonData.ikConstraints[input.readInt(true)]);
      for (let i = 0, c = input.readInt(true); i < c; i++) skin.constraints.push(skeletonData.transformConstraints[input.readInt(true)]);
      for (let i = 0, c = input.readInt(true); i < c; i++) skin.constraints.push(skeletonData.pathConstraints[input.readInt(true)]);
      slotCount = input.readInt(true);
    }
    for (let i = 0; i < slotCount; i++) {
      const slotIndex = input.readInt(true);
      for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) {
        const name = input.readStringRef()!;
        const attachment = readAttachment(skin, slotIndex, name);
        if (attachment) skin.setAttachment(slotIndex, name, attachment);
      }
    }
    return skin;
  };

  const defaultSkin = readSkin(true);
  if (defaultSkin) {
    skeletonData.defaultSkin = defaultSkin;
    skeletonData.skins.push(defaultSkin);
  }
  for (let i = 0, c = input.readInt(true); i < c; i++) skeletonData.skins.push(readSkin(false));

  for (const linked of linkedMeshes) {
    const skin = !linked.skin ? skeletonData.defaultSkin : skeletonData.findSkin(linked.skin);
    const parent = skin?.getAttachment(linked.slotIndex, linked.parent);
    if (!parent) throw new Error(`Parent mesh not found: ${linked.parent}`);
    linked.mesh.timelineAttachment = linked.inheritTimeline ? parent : linked.mesh;
    linked.mesh.setParentMesh(parent);
    if (linked.mesh.region != null) linked.mesh.updateRegion();
  }

  n = input.readInt(true);
  for (let i = 0; i < n; i++) {
    const data = new spine.EventData(input.readStringRef());
    data.intValue = input.readInt(false);
    data.floatValue = input.readFloat();
    data.stringValue = input.readString();
    data.audioPath = input.readString();
    if (data.audioPath) {
      data.volume = input.readFloat();
      data.balance = input.readFloat();
    }
    skeletonData.events.push(data);
  }

  n = input.readInt(true);
  for (let i = 0; i < n; i++) {
    const animationName = input.readString()!;
    skeletonData.animations.push(readAnimation(spine, input, animationName, skeletonData, scale));
  }
  return skeletonData;
}

function setBezier(input: BinaryInput, timeline: any, bezier: number, frame: number, value: number,
  time1: number, time2: number, value1: number, value2: number, scale: number): void {
  timeline.setBezier(bezier, frame, value, time1, value1, input.readFloat(), input.readFloat() * scale,
    input.readFloat(), input.readFloat() * scale, time2, value2);
}

function readTimeline1(input: BinaryInput, timeline: any, scale: number): any {
  let time = input.readFloat(), value = input.readFloat() * scale;
  for (let frame = 0, bezier = 0, last = timeline.getFrameCount() - 1; ; frame++) {
    timeline.setFrame(frame, time, value);
    if (frame === last) break;
    const time2 = input.readFloat(), value2 = input.readFloat() * scale;
    const curve = input.readByte();
    if (curve === CURVE_STEPPED) timeline.setStepped(frame);
    else if (curve === CURVE_BEZIER) setBezier(input, timeline, bezier++, frame, 0, time, time2, value, value2, scale);
    time = time2;
    value = value2;
  }
  return timeline;
}

function readTimeline2(input: BinaryInput, timeline: any, scale: number): any {
  let time = input.readFloat(), v1 = input.readFloat() * scale, v2 = input.readFloat() * scale;
  for (let frame = 0, bezier = 0, last = timeline.getFrameCount() - 1; ; frame++) {
    timeline.setFrame(frame, time, v1, v2);
    if (frame === last) break;
    const time2 = input.readFloat(), n1 = input.readFloat() * scale, n2 = input.readFloat() * scale;
    const curve = input.readByte();
    if (curve === CURVE_STEPPED) timeline.setStepped(frame);
    else if (curve === CURVE_BEZIER) {
      setBezier(input, timeline, bezier++, frame, 0, time, time2, v1, n1, scale);
      setBezier(input, timeline, bezier++, frame, 1, time, time2, v2, n2, scale);
    }
    time = time2;
    v1 = n1;
    v2 = n2;
  }
  return timeline;
}

// Reads `channels` unsigned-byte colour channels per key, as the RGBA/RGB/RGBA2/RGB2 slot timelines store them.
function readColorTimeline(input: BinaryInput, timeline: any, frameCount: number, channels: number): any {
  const read = () => Array.from({ length: channels }, () => input.readUnsignedByte() / 255);
  let time = input.readFloat();
  let values = read();
  for (let frame = 0, bezier = 0; ; frame++) {
    timeline.setFrame(frame, time, ...values);
    if (frame === frameCount - 1) break;
    const time2 = input.readFloat();
    const next = read();
    const curve = input.readByte();
    if (curve === CURVE_STEPPED) timeline.setStepped(frame);
    else if (curve === CURVE_BEZIER) {
      for (let c = 0; c < channels; c++) setBezier(input, timeline, bezier++, frame, c, time, time2, values[c], next[c], 1);
    }
    time = time2;
    values = next;
  }
  return timeline;
}

function readAnimation(spine: SpineModule, input: BinaryInput, name: string, skeletonData: any, scale: number): any {
  const { Utils, PositionMode, SpacingMode } = spine;
  input.readInt(true);
  const timelines: any[] = [];

  for (let i = 0, n = input.readInt(true); i < n; i++) {
    const slotIndex = input.readInt(true);
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) {
      const type = input.readByte();
      const frameCount = input.readInt(true);
      switch (type) {
        case 0: {
          const timeline = new spine.AttachmentTimeline(frameCount, slotIndex);
          for (let frame = 0; frame < frameCount; frame++) timeline.setFrame(frame, input.readFloat(), input.readStringRef());
          timelines.push(timeline);
          break;
        }
        case 1: timelines.push(readColorTimeline(input, new spine.RGBATimeline(frameCount, input.readInt(true), slotIndex), frameCount, 4)); break;
        case 2: timelines.push(readColorTimeline(input, new spine.RGBTimeline(frameCount, input.readInt(true), slotIndex), frameCount, 3)); break;
        case 3: timelines.push(readColorTimeline(input, new spine.RGBA2Timeline(frameCount, input.readInt(true), slotIndex), frameCount, 7)); break;
        case 4: timelines.push(readColorTimeline(input, new spine.RGB2Timeline(frameCount, input.readInt(true), slotIndex), frameCount, 6)); break;
        case 5: timelines.push(readColorTimeline(input, new spine.AlphaTimeline(frameCount, input.readInt(true), slotIndex), frameCount, 1)); break;
      }
    }
  }

  const boneTimelines: [any, number, 1 | 2][] = [
    [spine.RotateTimeline, 1, 1], [spine.TranslateTimeline, scale, 2], [spine.TranslateXTimeline, scale, 1],
    [spine.TranslateYTimeline, scale, 1], [spine.ScaleTimeline, 1, 2], [spine.ScaleXTimeline, 1, 1],
    [spine.ScaleYTimeline, 1, 1], [spine.ShearTimeline, 1, 2], [spine.ShearXTimeline, 1, 1], [spine.ShearYTimeline, 1, 1],
  ];
  for (let i = 0, n = input.readInt(true); i < n; i++) {
    const boneIndex = input.readInt(true);
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) {
      const type = input.readByte(), frameCount = input.readInt(true), bezierCount = input.readInt(true);
      const entry = boneTimelines[type];
      if (!entry) continue;
      const [Ctor, s, arity] = entry;
      const timeline = new Ctor(frameCount, bezierCount, boneIndex);
      timelines.push(arity === 1 ? readTimeline1(input, timeline, s) : readTimeline2(input, timeline, s));
    }
  }

  for (let i = 0, n = input.readInt(true); i < n; i++) {
    const index = input.readInt(true), frameCount = input.readInt(true), last = frameCount - 1;
    const timeline = new spine.IkConstraintTimeline(frameCount, input.readInt(true), index);
    let time = input.readFloat(), mix = input.readFloat(), softness = input.readFloat() * scale;
    for (let frame = 0, bezier = 0; ; frame++) {
      timeline.setFrame(frame, time, mix, softness, input.readByte(), input.readBoolean(), input.readBoolean());
      if (frame === last) break;
      const time2 = input.readFloat(), mix2 = input.readFloat(), softness2 = input.readFloat() * scale;
      const curve = input.readByte();
      if (curve === CURVE_STEPPED) timeline.setStepped(frame);
      else if (curve === CURVE_BEZIER) {
        setBezier(input, timeline, bezier++, frame, 0, time, time2, mix, mix2, 1);
        setBezier(input, timeline, bezier++, frame, 1, time, time2, softness, softness2, scale);
      }
      time = time2;
      mix = mix2;
      softness = softness2;
    }
    timelines.push(timeline);
  }

  const readMixes = (timeline: any, frameCount: number, count: number) => {
    const read = () => Array.from({ length: count }, () => input.readFloat());
    let time = input.readFloat();
    let values = read();
    for (let frame = 0, bezier = 0; ; frame++) {
      timeline.setFrame(frame, time, ...values);
      if (frame === frameCount - 1) break;
      const time2 = input.readFloat();
      const next = read();
      const curve = input.readByte();
      if (curve === CURVE_STEPPED) timeline.setStepped(frame);
      else if (curve === CURVE_BEZIER) {
        for (let c = 0; c < count; c++) setBezier(input, timeline, bezier++, frame, c, time, time2, values[c], next[c], 1);
      }
      time = time2;
      values = next;
    }
    return timeline;
  };

  for (let i = 0, n = input.readInt(true); i < n; i++) {
    const index = input.readInt(true), frameCount = input.readInt(true);
    timelines.push(readMixes(new spine.TransformConstraintTimeline(frameCount, input.readInt(true), index), frameCount, 6));
  }

  for (let i = 0, n = input.readInt(true); i < n; i++) {
    const index = input.readInt(true);
    const data = skeletonData.pathConstraints[index];
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) {
      const type = input.readByte();
      const frameCount = input.readInt(true), bezierCount = input.readInt(true);
      if (type === 0) {
        timelines.push(readTimeline1(input, new spine.PathConstraintPositionTimeline(frameCount, bezierCount, index),
          data.positionMode === PositionMode.Fixed ? scale : 1));
      } else if (type === 1) {
        timelines.push(readTimeline1(input, new spine.PathConstraintSpacingTimeline(frameCount, bezierCount, index),
          data.spacingMode === SpacingMode.Length || data.spacingMode === SpacingMode.Fixed ? scale : 1));
      } else if (type === 2) {
        timelines.push(readMixes(new spine.PathConstraintMixTimeline(frameCount, bezierCount, index), frameCount, 3));
      }
    }
  }

  for (let i = 0, n = input.readInt(true); i < n; i++) {
    const skin = skeletonData.skins[input.readInt(true)];
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) {
      const slotIndex = input.readInt(true);
      for (let iii = 0, nnn = input.readInt(true); iii < nnn; iii++) {
        const attachment = skin.getAttachment(slotIndex, input.readStringRef());
        const type = input.readByte();
        const frameCount = input.readInt(true);
        if (type === 0) {
          const weighted = attachment.bones;
          const vertices = attachment.vertices;
          const deformLength = weighted ? (vertices.length / 3) * 2 : vertices.length;
          const timeline = new spine.DeformTimeline(frameCount, input.readInt(true), slotIndex, attachment);
          let time = input.readFloat();
          for (let frame = 0, bezier = 0; ; frame++) {
            let deform;
            let end = input.readInt(true);
            if (end === 0) deform = weighted ? Utils.newFloatArray(deformLength) : vertices;
            else {
              deform = Utils.newFloatArray(deformLength);
              const start = input.readInt(true);
              end += start;
              for (let v = start; v < end; v++) deform[v] = input.readFloat() * scale;
              if (!weighted) for (let v = 0; v < deform.length; v++) deform[v] += vertices[v];
            }
            timeline.setFrame(frame, time, deform);
            if (frame === frameCount - 1) break;
            const time2 = input.readFloat();
            const curve = input.readByte();
            if (curve === CURVE_STEPPED) timeline.setStepped(frame);
            else if (curve === CURVE_BEZIER) setBezier(input, timeline, bezier++, frame, 0, time, time2, 0, 1, 1);
            time = time2;
          }
          timelines.push(timeline);
        } else if (type === 1) {
          const timeline = new spine.SequenceTimeline(frameCount, slotIndex, attachment);
          for (let frame = 0; frame < frameCount; frame++) {
            const time = input.readFloat();
            const modeAndIndex = input.readInt32();
            timeline.setFrame(frame, time, modeAndIndex & 0xf, modeAndIndex >> 4, input.readFloat());
          }
          timelines.push(timeline);
        }
      }
    }
  }

  const drawOrderCount = input.readInt(true);
  if (drawOrderCount > 0) {
    const timeline = new spine.DrawOrderTimeline(drawOrderCount);
    const slotCount = skeletonData.slots.length;
    for (let i = 0; i < drawOrderCount; i++) {
      const time = input.readFloat();
      const offsetCount = input.readInt(true);
      const drawOrder = new Array<number>(slotCount).fill(-1);
      const unchanged = new Array<number>(slotCount - offsetCount).fill(0);
      let originalIndex = 0, unchangedIndex = 0;
      for (let ii = 0; ii < offsetCount; ii++) {
        const slotIndex = input.readInt(true);
        while (originalIndex !== slotIndex) unchanged[unchangedIndex++] = originalIndex++;
        drawOrder[originalIndex + input.readInt(true)] = originalIndex++;
      }
      while (originalIndex < slotCount) unchanged[unchangedIndex++] = originalIndex++;
      for (let ii = slotCount - 1; ii >= 0; ii--) if (drawOrder[ii] === -1) drawOrder[ii] = unchanged[--unchangedIndex];
      timeline.setFrame(i, time, drawOrder);
    }
    timelines.push(timeline);
  }

  const eventCount = input.readInt(true);
  if (eventCount > 0) {
    const timeline = new spine.EventTimeline(eventCount);
    for (let i = 0; i < eventCount; i++) {
      const time = input.readFloat();
      const eventData = skeletonData.events[input.readInt(true)];
      const event = new spine.Event(time, eventData);
      event.intValue = input.readInt(false);
      event.floatValue = input.readFloat();
      event.stringValue = input.readBoolean() ? input.readString() : eventData.stringValue;
      if (event.data.audioPath) {
        event.volume = input.readFloat();
        event.balance = input.readFloat();
      }
      timeline.setFrame(i, event);
    }
    timelines.push(timeline);
  }

  let duration = 0;
  for (const timeline of timelines) duration = Math.max(duration, timeline.getDuration());
  return new spine.Animation(name, timelines, duration);
}
