import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute } from "node:path";
import { studioRoute } from "./route.js";

export interface Repository {
  id: string;
  root: string;
  identity?: string;
  route?: string;
}

export interface AppState {
  version: 1;
  activeId?: string;
  repositories: Repository[];
}

function isRepository(value: unknown): value is Repository {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Repository>;
  return (
    typeof item.id === "string" &&
    /^[a-f0-9-]{36}$/i.test(item.id) &&
    typeof item.root === "string" &&
    isAbsolute(item.root) &&
    (item.identity === undefined ||
      (typeof item.identity === "string" &&
        /^-?\d+:\d+:\d+$/.test(item.identity)))
  );
}

export async function readAppState(
  file: string,
): Promise<{ data: AppState; error?: string }> {
  const empty: AppState = { version: 1, repositories: [] };
  try {
    const data = JSON.parse(
      await readFile(file, "utf8"),
    ) as Partial<AppState> | null;
    if (
      data?.version !== 1 ||
      !Array.isArray(data.repositories) ||
      !data.repositories.every(isRepository) ||
      new Set(data.repositories.map(({ id }) => id)).size !==
        data.repositories.length ||
      (data.activeId !== undefined &&
        !data.repositories.some(({ id }) => id === data.activeId))
    ) {
      throw new Error("Invalid repository state.");
    }
    return {
      data: {
        version: 1,
        activeId: data.activeId,
        repositories: data.repositories.map(
          ({ id, root, identity, route }) => ({
            id,
            root,
            identity,
            route: typeof route === "string" ? studioRoute(route) : undefined,
          }),
        ),
      },
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return { data: empty };
    return {
      data: empty,
      error:
        "Studio could not read its saved folders. Add them again to restore the list.",
    };
  }
}

export async function writeAppState(file: string, data: AppState) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  await mkdir(dirname(file), { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(data) + "\n", {
      mode: 0o600,
      flag: "wx",
    });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}
