import type { ProjectConfig } from "@sashaangelm/designkit";

export default {
  entry: "src/designkit.root.tsx",
  output: "output",
  cacheIgnore: ["README.md", "AGENTS.md"],
  export: { format: "png", scale: 1 },
} satisfies ProjectConfig;
