declare module "virtual:designkit-registry" {
  export const workspaceRoot: string;
  export const source: string;
  const load: () => Promise<{ default: import("react").ComponentType }>;
  export default load;
}

declare module "virtual:designkit-css";
