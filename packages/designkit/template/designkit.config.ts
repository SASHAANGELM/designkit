import type { ProjectConfig } from "designkit";

export default {
  entry: "designkit.root.tsx",
  output: "output",
  export: { format: "png", scale: 1 },
} satisfies ProjectConfig;
