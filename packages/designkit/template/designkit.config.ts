import type { ProjectConfig } from "@sashaangelm/designkit";

export default {
  entry: "src/designkit.root.tsx",
  output: "outputs",
  export: { format: "png", scale: 1 },
} satisfies ProjectConfig;
