declare module "virtual:designkit-registry" {
  const sources: {
    source: string;
    load: () => Promise<{ default: unknown }>;
  }[];
  export default sources;
}

declare module "virtual:designkit-css";
