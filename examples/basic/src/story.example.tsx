import { useState } from "react";
import {
  Frame,
  Page,
  Project,
  Root,
  Scene,
  Story,
  click,
  expectText,
  mark,
  press,
  useStory,
  wait,
} from "@sashaangelm/designkit";
import "./styles/story.css";

const perks = [
  { id: "ember", icon: "🔥", name: "Ember", note: "Burn on every third hit" },
  { id: "tide", icon: "🌊", name: "Tide", note: "Heal when you dodge" },
  { id: "bolt", icon: "⚡", name: "Bolt", note: "Chain to nearby enemies" },
];
const durations = [
  { id: "run", icon: "⏳", name: "This run", note: "Twice the power" },
  { id: "forever", icon: "♾️", name: "Permanent", note: "Yours to keep" },
];

type Option = (typeof perks)[number];

function Choice({
  step,
  title,
  options,
  onChoose,
}: {
  step: string;
  title: string;
  options: Option[];
  onChoose: (option: Option) => void;
}) {
  const [picked, setPicked] = useState<string>();
  return (
    <section className="perk-choice">
      <p className="perk-step">{step}</p>
      <h1>{title}</h1>
      <div className="perk-options">
        {options.map((option, index) => (
          <button
            key={option.id}
            id={option.id}
            className="perk-card"
            data-picked={
              picked === undefined ? undefined : picked === option.id
            }
            disabled={picked !== undefined}
            style={{ animationDelay: `${250 + index * 110}ms` }}
            onClick={() => {
              setPicked(option.id);
              // Let the selection land before the next scene enters.
              setTimeout(() => onChoose(option), 650);
            }}
          >
            <span>{option.icon}</span>
            <strong>{option.name}</strong>
            <small>{option.note}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function ChoosePerk({ onChoose }: { onChoose: (perk: Option) => void }) {
  const { go } = useStory();
  return (
    <Choice
      step="Level 12"
      title="Choose a perk"
      options={perks}
      onChoose={(perk) => {
        onChoose(perk);
        go("duration");
      }}
    />
  );
}

function ChooseDuration({ onChoose }: { onChoose: (item: Option) => void }) {
  const { go } = useStory();
  return (
    <Choice
      step="One more thing"
      title="How long?"
      options={durations}
      onChoose={(item) => {
        onChoose(item);
        go("result");
      }}
    />
  );
}

function PerkStory({ start }: { start?: string }) {
  // State above the story is shared by every scene.
  const [perk, setPerk] = useState(perks[2]);
  const [duration, setDuration] = useState(durations[1]);
  return (
    <Story start={start} className="perk-story">
      {/* Leaves by itself after 1.8 seconds. */}
      <Scene id="intro" duration={1800}>
        <div className="perk-center">
          <p className="perk-step">Boss defeated</p>
          <h1 className="perk-title">Level up</h1>
        </div>
      </Scene>
      {/* These two wait for a choice. */}
      <Scene id="perk" transition="slide-up">
        <ChoosePerk onChoose={setPerk} />
      </Scene>
      <Scene id="duration" transition="slide-left">
        <ChooseDuration onChoose={setDuration} />
      </Scene>
      <Scene id="result" transition={{ type: "zoom", duration: 600 }}>
        <div className="perk-center">
          <span className="perk-burst">{perk.icon}</span>
          <h1>{perk.name} unlocked</h1>
          <p className="perk-step">{duration.name}</p>
        </div>
      </Scene>
    </Story>
  );
}

export default function App() {
  return (
    <Root>
      <Project id="game" name="Game">
        <Page
          id="perks"
          name="Perks"
          relationships={[
            { kind: "flow", from: "choose", to: "duration" },
            { kind: "flow", from: "duration", to: "result" },
          ]}
        >
          <Frame
            id="story"
            name="Perk story"
            width={1280}
            height={720}
            timeline={[
              wait(1000),
              mark("intro"),
              wait(2000),
              mark("choose"),
              click("text=Bolt"),
              wait(300),
              mark("picked"),
              wait(2200),
              click("#forever"),
              wait(1500),
              expectText("Bolt unlocked"),
              expectText("Permanent"),
              mark("result"),
              wait(1500),
            ]}
          >
            <PerkStory />
          </Frame>
          <Frame id="choose" name="Choose a perk" width={1280} height={720}>
            <PerkStory start="perk" />
          </Frame>
          <Frame
            id="duration"
            name="Choose a duration"
            width={1280}
            height={720}
            timeline={[
              wait(900),
              press("Tab"),
              press("Tab"),
              wait(400),
              press("Enter"),
              wait(2000),
              expectText("Permanent"),
            ]}
          >
            <PerkStory start="duration" />
          </Frame>
          <Frame id="result" name="Unlocked" width={1280} height={720}>
            <PerkStory start="result" />
          </Frame>
        </Page>
      </Project>
    </Root>
  );
}
