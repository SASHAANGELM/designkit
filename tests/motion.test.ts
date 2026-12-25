import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  exportProject,
  inspectProject,
} from "../packages/designkit/dist/exporter.js";
import type { ExportOptions } from "../packages/designkit/dist/selection.js";
import { launchBrowser } from "../packages/designkit/dist/browser.js";
import { startStudio } from "../packages/designkit/dist/studio-server.js";

const example = fileURLToPath(new URL("../examples/basic", import.meta.url));
const sharp = createRequire(
  new URL("../packages/designkit/dist/cli.js", import.meta.url),
)("sharp");

const source = `
import { useEffect, useRef, useState } from "react";
import { Root, Project, Page, Frame, Story, Scene, useStory, click, expectHidden,
  expectText, mark, press, typeText, wait } from "@sashaangelm/designkit";
const css = \`
@keyframes out { to { opacity: 0 } }
@keyframes move { from { transform: translateX(-100px) } to { transform: translateX(0) } }
.box { position: absolute; width: 20px; height: 20px }
.toast { background: red; animation: out 300ms linear forwards }
.nested { animation: move 400ms linear forwards }
.fill { position: absolute; inset: 0 }
\`;
function Motion() {
  const [ticks, setTicks] = useState(0);
  const bar = useRef(null);
  useEffect(() => {
    const timer = setInterval(() => setTicks((value) => value + 1), 100);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      bar.current.style.width = Math.min(200, (now - start) / 5) + "px";
      frame = requestAnimationFrame(step);
    });
    return () => { clearInterval(timer); cancelAnimationFrame(frame); };
  }, []);
  return <><style>{css}</style>
    <div className="box toast">Saved</div>
    <div ref={bar} style={{ position: "absolute", top: 40, height: 20, background: "lime" }} />
    <div style={{ position: "absolute", top: 80, left: Math.min(ticks, 9) * 20, width: 20, height: 20, background: "blue" }} />
    <div className="nested" style={{ position: "absolute", top: 120 }}>
      <Frame id="badge" name="Badge" width={40} height={20} background="orange" />
    </div></>;
}
function Pick() {
  const { go } = useStory();
  const [name, setName] = useState("");
  return <div className="fill" style={{ background: "blue" }}>
    <button id="go" style={{ position: "absolute", left: 20, top: 20 }} onClick={() => go("done")}>Choose</button>
    <input id="name" style={{ position: "absolute", left: 20, top: 60 }} value={name} onChange={(event) => setName(event.target.value)} />
    <p style={{ position: "absolute", left: 20, top: 90 }}>Hello {name}</p>
  </div>;
}
function Flow() {
  return <><style>{css}</style><Story transition={{ type: "slide-left", duration: 200 }}>
    <Scene id="intro" duration={500}><div className="fill" style={{ background: "red" }}>Intro</div></Scene>
    <Scene id="pick"><Pick /></Scene>
    <Scene id="done"><div className="fill" style={{ background: "lime" }}>Done</div></Scene>
  </Story></>;
}
const size = { width: 200, height: 160 };
export default function App() {
  return <Root><Project id="p" name="P"><Page id="m" name="M">
    <Frame id="motion" name="Motion" {...size} background="white"><Motion /></Frame>
    <Frame id="flow" name="Flow" {...size} timeline={[
      wait(400), expectText("Intro"), wait(400), expectHidden("Intro"),
      typeText("#name", "Ada", { delay: 20 }), expectText("Hello Ada"), mark("typed"),
      click("text=Choose", { move: 100 }), wait(300), expectText("Done"), mark("done"), wait(100),
    ]}><Flow /></Frame>
    <Frame id="broken" name="Broken" {...size} timeline={[wait(100), press("Enter"), click("#missing")]}><Flow /></Frame>
    <Frame id="clip" name="Clip" {...size}><video autoPlay muted src={new URL("./assets/clip.webm", import.meta.url).href} style={{ width: 200, height: 160 }} /></Frame>
  </Page></Project></Root>;
}`;

let project: string;
beforeAll(async () => {
  project = await mkdtemp(join(example, ".motion-test-"));
  await mkdir(join(project, "src/assets"), { recursive: true });
  await writeFile(join(project, "src/designkit.root.tsx"), source);
});
afterAll(() => rm(project, { recursive: true, force: true }));

async function render(frame: string, options: ExportOptions = {}) {
  const report = await exportProject(project, {
    frame: ["p/m/" + frame],
    force: true,
    ...options,
  });
  expect(report.errors).toEqual([]);
  const [file] = report.files;
  return { ...file, bytes: await readFile(join(project, file.path)) };
}

async function pixel(bytes: Buffer, left: number, top: number) {
  return [
    ...(await sharp(bytes)
      .extract({ left, top, width: 1, height: 1 })
      .removeAlpha()
      .raw()
      .toBuffer()),
  ];
}

test("stills show where finite animations end", async () => {
  const { bytes } = await render("motion");
  expect(await pixel(bytes, 2, 18)).toEqual([255, 255, 255]);
  const nested = await render("motion/badge");
  expect(nested).toMatchObject({ width: 40, height: 20 });
  expect(await pixel(nested.bytes, 30, 10)).toEqual([255, 165, 0]);
}, 30_000);

test("a moment controls CSS, timers, and animation frames repeatably", async () => {
  const first = await render("motion", { at: 350 });
  expect(first.path).toBe("output/p/m/motion@350ms.png");
  const second = await render("motion", { at: 350 });
  expect(second.bytes.equals(first.bytes)).toBe(true);
  // Three 100 ms ticks, and a bar growing 1 px every 5 ms.
  expect(await pixel(first.bytes, 70, 90)).toEqual([0, 0, 255]);
  expect(await pixel(first.bytes, 60, 50)).toEqual([0, 255, 0]);
  expect(await pixel(first.bytes, 75, 50)).toEqual([255, 255, 255]);
  const early = await render("motion", { at: 150 });
  const [, green] = await pixel(early.bytes, 2, 18);
  expect(green).toBeGreaterThan(110);
  expect(green).toBeLessThan(145);
  const cached = await exportProject(project, {
    frame: ["p/m/motion"],
    at: 150,
  });
  expect(cached.files[0].status).toBe("cached");
}, 30_000);

test("a story follows time and input, and marks name its moments", async () => {
  expect(
    await pixel((await render("flow", { at: 100 })).bytes, 150, 140),
  ).toEqual([255, 0, 0]);
  const middle = (await render("flow", { at: 540 })).bytes;
  expect(await pixel(middle, 2, 140)).toEqual([255, 0, 0]);
  expect(await pixel(middle, 198, 140)).toEqual([0, 0, 255]);
  const typed = await render("flow", { at: "typed" });
  expect(typed.path).toBe("output/p/m/flow@at-typed.png");
  expect(await pixel(typed.bytes, 150, 140)).toEqual([0, 0, 255]);
  expect(
    await pixel((await render("flow", { at: "done" })).bytes, 150, 140),
  ).toEqual([0, 255, 0]);
  const unknown = await exportProject(project, {
    frame: ["p/m/flow"],
    at: "nope",
  });
  expect(unknown.errors[0].message).toContain('Unknown timeline mark "nope"');
}, 30_000);

test("check runs timelines and names the failing step", async () => {
  await writeFile(join(project, "src/assets/clip.webm"), "");
  const passed = await inspectProject(project, true, "p/m/flow");
  expect(passed.errors).toEqual([]);
  expect(passed.projects[0].pages[0].frames[1].timeline).toMatchObject({
    duration: 1360,
    marks: [
      { name: "typed", time: 860 },
      { name: "done", time: 1260 },
    ],
  });
  const failed = await inspectProject(project, true, "p/m/broken");
  expect(failed.errors).toEqual([
    expect.objectContaining({
      code: "TIMELINE_FAILED",
      selector: "p/m/broken",
      message:
        'Timeline step 3 (click "#missing") at 100 ms: No visible element matches "#missing".',
    }),
  ]);
}, 30_000);

test("exports playable video and film strips", async () => {
  const webm = await render("flow", { format: "webm", fps: 20 });
  expect(webm).toMatchObject({ width: 200, height: 160 });
  await copyFile(
    join(project, webm.path),
    join(project, "src/assets/clip.webm"),
  );
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const video = await page.evaluate(async (data) => {
      const video = document.createElement("video");
      video.src = "data:video/webm;base64," + data;
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = reject;
      });
      return [video.duration, video.videoWidth, video.videoHeight];
    }, webm.bytes.toString("base64"));
    expect(video[0]).toBeCloseTo(1.35, 1);
    expect(video.slice(1)).toEqual([200, 160]);
  } finally {
    await browser.close();
  }
  // The exported clip becomes footage that follows the same clock.
  const [red, , blue] = await pixel(
    (await render("clip", { at: 200 })).bytes,
    150,
    140,
  );
  expect(red).toBeGreaterThan(200);
  expect(blue).toBeLessThan(60);
  const [laterRed, , laterBlue] = await pixel(
    (await render("clip", { at: 800 })).bytes,
    150,
    140,
  );
  expect(laterRed).toBeLessThan(60);
  expect(laterBlue).toBeGreaterThan(200);

  const strip = await render("flow", { strip: 5 });
  expect(strip.path).toBe("output/p/m/flow@strip.png");
  expect(await sharp(strip.bytes).metadata()).toMatchObject({
    width: strip.width,
    height: strip.height,
  });
  const failed = await exportProject(project, {
    frame: ["p/m/broken"],
    format: "webm",
  });
  expect(failed.errors[0]).toMatchObject({ code: "CAPTURE_FAILED" });
  expect(failed.files).toEqual([]);
  const nested = await exportProject(project, {
    frame: ["p/m/motion/badge"],
    format: "webm",
  });
  expect(nested.errors[0]).toMatchObject({ code: "UNSUPPORTED_EXPORT" });
}, 60_000);

test("Studio plays, seeks, and interacts with a frame", async () => {
  const studio = await startStudio(project);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(studio.origin + "/?view=page&frame=p/m/flow");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const player = page.getByRole("region", { name: "Flow player" });
    await player.getByRole("button", { name: "Replay" }).waitFor();
    const playback = page.frameLocator('iframe[title="Flow playback"]');
    expect(await playback.getByText("Done").isVisible()).toBe(true);

    await player.getByRole("button", { name: "Go to typed" }).click();
    await playback.getByText("Hello Ada").waitFor();
    await expect
      .poll(() => player.locator("output").textContent())
      .toBe("0.86 / 1.36 s");
    await player.getByRole("slider").fill("100");
    await playback.getByText("Intro").waitFor();

    await player.getByRole("button", { name: "Interact" }).click();
    const live = page.frameLocator('iframe[title="Flow interactive preview"]');
    await live.getByRole("button", { name: "Choose" }).click();
    await live.getByText("Done").waitFor();

    // A source change reloads Studio and keeps the player open.
    await page.reload();
    await player.waitFor();
    await player.press("Escape");
    await player.waitFor({ state: "detached" });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    await studio.server.close();
  }
}, 60_000);
