import {
  Children,
  Fragment,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ComponentPropsWithoutRef,
  ReactElement,
  ReactNode,
  RefObject,
} from "react";

const presets = {
  fade: [
    [{ opacity: 0 }, { opacity: 1 }],
    [{ opacity: 1 }, { opacity: 0 }],
  ],
  "slide-left": slide("100%, 0", "-100%, 0"),
  "slide-right": slide("-100%, 0", "100%, 0"),
  "slide-up": slide("0, 100%", "0, -100%"),
  "slide-down": slide("0, -100%", "0, 100%"),
  zoom: [
    [
      { opacity: 0, transform: "scale(.92)" },
      { opacity: 1, transform: "scale(1)" },
    ],
    [
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0, transform: "scale(1.08)" },
    ],
  ],
} satisfies Record<string, [Keyframe[], Keyframe[]]>;

function slide(from: string, to: string): [Keyframe[], Keyframe[]] {
  const at = (value: string) => ({ transform: `translate(${value})` });
  return [
    [at(from), at("0, 0")],
    [at("0, 0"), at(to)],
  ];
}

export type TransitionName = keyof typeof presets | "none";

export interface TransitionOptions {
  type?: TransitionName;
  /** Milliseconds. Defaults to 400. */
  duration?: number;
  easing?: string;
  /** Custom keyframes replace the named type. */
  enter?: Keyframe[];
  exit?: Keyframe[];
}

export type SceneTransition = TransitionName | TransitionOptions;

export interface SceneProps {
  id: string;
  /** Leave this scene automatically after this many milliseconds. */
  duration?: number;
  /** The scene that follows. Defaults to the next one declared. */
  next?: string;
  /** How this scene enters. */
  transition?: SceneTransition;
  children?: ReactNode;
}

export function Scene({ id }: SceneProps): never {
  throw new Error(`Declare <Scene id="${id}"> directly inside <Story>.`);
}

export interface StoryControls {
  /** The current scene ID. */
  scene: string;
  /** Change to a scene. Does nothing when it is already current. */
  go(scene: string, transition?: SceneTransition): void;
  /** Change to the scene that follows the current one, if any. */
  next(transition?: SceneTransition): void;
  /** Return to the starting scene and replay it. */
  restart(): void;
}

const StoryContext = createContext<StoryControls | null>(null);

export function useStory(): StoryControls {
  const story = useContext(StoryContext);
  if (!story) throw new Error("Call useStory() inside a <Story>.");
  return story;
}

export interface StoryProps extends ComponentPropsWithoutRef<"div"> {
  /** The first scene. Defaults to the first one declared. */
  start?: string;
  /** The default transition between scenes. */
  transition?: SceneTransition;
}

type Layer = { id: string; key: number };
type State = {
  current: Layer;
  leaving?: Layer;
  transition: Required<Pick<TransitionOptions, "duration" | "easing">> & {
    enter?: Keyframe[];
    exit?: Keyframe[];
    blend: boolean;
  };
};

function resolveTransition(input: SceneTransition): State["transition"] {
  const options = typeof input === "string" ? { type: input } : input;
  const custom = options.enter ?? options.exit;
  const type = options.type ?? (custom ? "none" : "fade");
  if (type !== "none" && !Object.hasOwn(presets, type))
    throw new Error(`Unknown scene transition "${type}".`);
  const [enter, exit] = type === "none" ? [] : presets[type];
  const reduced =
    !window.designkitClock &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const instant = reduced || (type === "none" && !custom);
  return {
    duration: instant ? 0 : (options.duration ?? 400),
    easing: options.easing ?? "cubic-bezier(.2,0,0,1)",
    enter: options.enter ?? enter,
    exit: options.exit ?? exit,
    blend: type === "fade" && !custom,
  };
}

function flatten(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
      ? flatten(child.props.children)
      : [child],
  );
}

function readScenes(children: ReactNode) {
  const scenes = flatten(children).map((child) => {
    if (!isValidElement(child) || child.type !== Scene)
      throw new Error("A <Story> must contain only <Scene> elements.");
    return (child as ReactElement<SceneProps>).props;
  });
  if (!scenes.length) throw new Error("A <Story> needs at least one <Scene>.");
  const byId = new Map(scenes.map((scene) => [scene.id, scene]));
  if (byId.size !== scenes.length)
    throw new Error("Scene IDs must be unique in a <Story>.");
  for (const { id, next } of scenes)
    if (next !== undefined && !byId.has(next))
      throw new Error(`Scene "${id}" leads to unknown scene "${next}".`);
  return { scenes, byId };
}

type Scenes = ReturnType<typeof readScenes>;

function following({ scenes }: Scenes, id: string) {
  const index = scenes.findIndex((scene) => scene.id === id);
  return scenes[index].next ?? scenes[index + 1]?.id;
}

/** How long timed scenes run before the story waits for input. */
function timedDuration(story: Scenes, start: string) {
  const seen = new Set<string>();
  let total = 0;
  let id: string | undefined = start;
  while (id !== undefined && !seen.has(id)) {
    seen.add(id);
    const { duration } = story.byId.get(id)!;
    if (duration === undefined) return total ? total + 1000 : 0;
    total += duration;
    id = following(story, id);
  }
  return total;
}

export function Story({
  start,
  transition = "fade",
  children,
  style,
  ...props
}: StoryProps) {
  const story = readScenes(children);
  const first = start ?? story.scenes[0].id;
  if (!story.byId.has(first))
    throw new Error(`Unknown starting scene "${first}".`);
  const [state, setState] = useState<State>(() => ({
    current: { id: first, key: 0 },
    transition: resolveTransition("none"),
  }));
  const latest = useRef({ story, transition, first, scene: state.current.id });
  useLayoutEffect(() => {
    latest.current = { story, transition, first, scene: state.current.id };
  });

  const change = useCallback(
    (id: string, input: SceneTransition | undefined, replay = false) => {
      const { story, transition } = latest.current;
      const scene = story.byId.get(id);
      if (!scene) throw new Error(`Unknown scene "${id}".`);
      const resolved = resolveTransition(
        input ?? scene.transition ?? transition,
      );
      setState((previous) =>
        previous.current.id === id && !replay
          ? previous
          : {
              current: { id, key: previous.current.key + 1 },
              leaving: resolved.duration ? previous.current : undefined,
              transition: resolved,
            },
      );
    },
    [],
  );
  const { current, leaving, transition: active } = state;
  const controls = useMemo<StoryControls>(
    () => ({
      scene: current.id,
      go: (id, input) => change(id, input),
      next: (input) => {
        const { story, scene } = latest.current;
        const id = following(story, scene);
        if (id !== undefined) change(id, input);
      },
      restart: () => change(latest.current.first, "none", true),
    }),
    [change, current.id],
  );

  const entering = useRef<HTMLDivElement>(null);
  const exiting = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!leaving) return;
    const { duration, easing, enter, exit } = active;
    const run = (ref: RefObject<HTMLDivElement | null>, frames?: Keyframe[]) =>
      frames &&
      ref.current?.animate(frames, { duration, easing, fill: "both" });
    const animations = [run(entering, enter), run(exiting, exit)];
    const timer = setTimeout(
      () =>
        setState((previous) =>
          previous.current.key === current.key
            ? { ...previous, leaving: undefined }
            : previous,
        ),
      duration,
    );
    return () => {
      clearTimeout(timer);
      animations.forEach((animation) => animation?.cancel());
    };
  }, [leaving, current.key, active]);

  const scene = story.byId.get(current.id);
  const { duration } = scene ?? {};
  const upcoming = scene && following(story, current.id);
  useEffect(() => {
    if (duration === undefined || upcoming === undefined) return;
    const timer = setTimeout(() => change(upcoming, undefined), duration);
    return () => clearTimeout(timer);
  }, [change, current.key, duration, upcoming]);

  const layer = (
    { id, key }: Layer,
    phase: "enter" | "current" | "exit",
    ref: RefObject<HTMLDivElement | null>,
  ) => (
    <div
      key={key}
      ref={ref}
      data-scene={id}
      data-scene-phase={phase}
      inert={phase === "exit"}
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        // Adding both layers keeps a crossfade opaque.
        mixBlendMode:
          phase === "enter" && active.blend ? "plus-lighter" : undefined,
      }}
    >
      {story.byId.get(id)?.children}
    </div>
  );
  return (
    <StoryContext.Provider value={controls}>
      <div
        {...props}
        data-designkit-story={timedDuration(story, first)}
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
          isolation: "isolate",
          ...style,
        }}
      >
        {leaving && layer(leaving, "exit", exiting)}
        {layer(current, leaving ? "enter" : "current", entering)}
      </div>
    </StoryContext.Provider>
  );
}
