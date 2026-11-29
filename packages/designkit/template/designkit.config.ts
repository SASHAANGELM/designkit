import type { ProjectConfig } from "@sashaangelm/designkit";

export default {
  entry: "src/designkit.root.tsx",
  output: "output",
  export: { format: "png", scale: 1 },
} satisfies ProjectConfig;
