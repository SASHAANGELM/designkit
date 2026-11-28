import type { ProjectConfig } from "designkit";

export default {
  designs: "designs/**/*.design.tsx",
  output: "output",
  export: { format: "png", scale: 1 },
} satisfies ProjectConfig;
