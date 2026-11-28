import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { arch, platform } from "node:os";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { exportProject } from "../packages/designkit/dist/exporter.js";
import { startServer } from "../packages/designkit/dist/server.js";

const example = fileURLToPath(new URL("../examples/basic", import.meta.url));
const project = await mkdtemp(join(example, ".bench-"));

function verify(report, count) {
  if (report.errors.length || report.files.length !== count) {
    throw new Error(JSON.stringify(report));
  }
}

async function measure(action) {
  const start = performance.now();
  const result = await action();
  return { result, ms: Math.round(performance.now() - start) };
}

try {
  const results = [];
  for (const count of [1, 10, 100]) {
    // Small, fixed-size artboards keep this baseline focused on per-frame costs.
    await writeFile(
      join(project, "designkit.root.tsx"),
      `
      import { Root, Project, Page, Frame } from '@sashaangelm/designkit';
      export default function App() {
        return <Root><Project id="benchmark" name="Benchmark"><Page id="bench" name="Frames">
          {Array.from({ length: ${count} }, (_, n) => (
            <Frame key={n} id={'frame-' + n} name={'Frame ' + n} width={320} height={240}>
              <div style={{ padding: 32, background: '#132b24', color: '#e9ffc2' }}>Frame {n}</div>
            </Frame>
          ))}
        </Page></Project></Root>;
      }
    `,
    );
    const cold = await measure(() =>
      exportProject(project, { overwrite: true }),
    );
    verify(cold.result, count);
    const session = await startServer(project);
    try {
      verify(
        await exportProject(
          project,
          { frame: ["benchmark/bench/frame-0"], overwrite: true },
          session,
        ),
        1,
      );
      const warm = await measure(() =>
        exportProject(project, { overwrite: true }, session),
      );
      verify(warm.result, count);
      results.push({ frames: count, coldMs: cold.ms, warmServerMs: warm.ms });
    } finally {
      await session.server.close();
    }
  }
  console.log(
    JSON.stringify(
      { platform: platform(), arch: arch(), node: process.version, results },
      null,
      2,
    ),
  );
} finally {
  await rm(project, { recursive: true, force: true });
}
