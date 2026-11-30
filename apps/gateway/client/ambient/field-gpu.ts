import { effect, frame, init, surface, type Gpu } from "vgpu";
import fieldShader from "./field.wgsl";

/**
 * THE GPU FIELD UNDER THE SCENE (after ora's study-ui, src/components/field/field-renderer.ts): the only module that
 * touches WebGPU, through vgpu. Started only where the browser hands out an adapter; when it cannot start, or its
 * device is lost, the page's own wash stays under the scene and nothing else changes.
 */
export interface FieldInputs {
  readonly ink: readonly [number, number, number];
  readonly light: readonly [number, number, number];
  readonly ok: readonly [number, number, number];
  readonly dark: boolean;
  readonly seed: number;
}

export interface FieldFrame {
  /** Seconds of drift. */
  readonly time: number;
  /** Each workspace's box in the canvas, as fractions (centre x, centre y, width, height), and its depth in .w of act. */
  readonly ws: readonly (readonly [number, number, number, number])[];
  /** What is happening in each: the colour of the door just used (0..1 rgb) and how strongly. */
  readonly act: readonly (readonly [number, number, number, number])[];
  readonly verdict: readonly number[];
}

export interface GpuField {
  draw(f: FieldFrame): void;
  setInputs(i: FieldInputs): void;
  dispose(): void;
}

const srgb01 = (c: readonly [number, number, number]): [number, number, number] => [c[0] / 255, c[1] / 255, c[2] / 255];

export async function startField(canvas: HTMLCanvasElement, inputs: FieldInputs, onLost: () => void): Promise<GpuField> {
  const gpu: Gpu = await init({ powerPreference: "low-power" });
  const view = surface(gpu, canvas, { dpr: [1, 1.5], alphaMode: "premultiplied", clearColor: [0, 0, 0, 0] });
  const zero: [number, number, number, number] = [0, 0, 0, 0];
  const five = () => [zero, zero, zero, zero, zero];
  const uniforms = (i: FieldInputs) => ({ ink: srgb01(i.ink), light: srgb01(i.light), ok: srgb01(i.ok), dark: i.dark ? 1 : 0, seed: i.seed, density: 7 });
  const fx = effect(gpu, fieldShader, {
    label: "workspaces-field",
    set: { field: { ...uniforms(inputs), aspect: 1, time: 0, pad0: 0, pad1: 0, ws: five(), act: five(), verdict: [0, 0, 0, 0], verdict2: 0, pad2: 0, pad3: 0, pad4: 0 } },
  });
  let disposed = false;
  void gpu.lost.then((info) => {
    console.warn(`workspaces-field: the GPU device was lost (${info.reason}): ${info.message}`);
    if (!disposed) onLost();
  });
  return {
    draw(f) {
      if (disposed) return;
      const [w, h] = view.size;
      fx.set({ field: { time: f.time, aspect: h > 0 ? w / h : 1, ws: f.ws.map((b) => [...b]), act: f.act.map((a) => [...a]), verdict: [f.verdict[0] ?? 0, f.verdict[1] ?? 0, f.verdict[2] ?? 0, f.verdict[3] ?? 0], verdict2: f.verdict[4] ?? 0 } });
      frame(gpu, (target) => target.pass(view, fx));
    },
    setInputs(i) {
      if (!disposed) fx.set({ field: uniforms(i) });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      fx.dispose();
      view.dispose();
      gpu.dispose();
    },
  };
}
