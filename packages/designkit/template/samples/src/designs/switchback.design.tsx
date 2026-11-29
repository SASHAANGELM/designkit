import { Frame, Page, Project } from "@sashaangelm/designkit";
import "../styles/switchback.css";

const trails = {
  ridge: {
    name: "Ridge Loop",
    code: "R1",
    distance: "6.2 km",
    climb: "+320 m",
    accent: "ochre",
  },
  fern: {
    name: "Fern Crossing",
    code: "F2",
    distance: "3.8 km",
    climb: "+85 m",
    accent: "mint",
  },
} as const;

type Trail = (typeof trails)[keyof typeof trails];

function TrailMarker({ trail }: { trail: Trail }) {
  return (
    <Frame id="marker" name="Trail marker" className="trail-marker">
      {trail.code}
    </Frame>
  );
}

function TrailArtwork({ trail, sign }: { trail: Trail; sign?: boolean }) {
  return (
    <div className={`trail-artwork trail-artwork--${trail.accent}`}>
      <div className="trail-contours" aria-hidden="true" />
      <header>
        <span>Switchback / Trail System</span>
        <TrailMarker trail={trail} />
      </header>
      <div className="trail-copy">
        <h1>{trail.name}</h1>
        <p>
          {sign ? "Trailhead ahead →" : `${trail.distance} / ${trail.climb}`}
        </p>
      </div>
    </div>
  );
}

export default function SwitchbackProject() {
  return (
    <Project id="switchback" name="Switchback">
      <Page id="guides" name="Trail Guides">
        <Frame
          id="ridge-card"
          name="Ridge Loop card"
          width={960}
          height={640}
          className="trail-frame"
        >
          <TrailArtwork trail={trails.ridge} />
        </Frame>
        <Frame
          id="fern-card"
          name="Fern Crossing card"
          width={960}
          height={640}
          className="trail-frame"
        >
          <TrailArtwork trail={trails.fern} />
        </Frame>
        <Frame
          id="ridge-poster"
          name="Ridge Loop poster"
          width={720}
          height={1040}
          className="trail-frame trail-frame--tall"
        >
          <TrailArtwork trail={trails.ridge} />
        </Frame>
      </Page>
      <Page id="wayfinding" name="Wayfinding">
        <Frame
          id="ridge-sign"
          name="Ridge Loop sign"
          width={1160}
          height={460}
          className="trail-frame"
        >
          <TrailArtwork trail={trails.ridge} sign />
        </Frame>
        <Frame
          id="fern-sign"
          name="Fern Crossing sign"
          width={1160}
          height={460}
          className="trail-frame"
        >
          <TrailArtwork trail={trails.fern} sign />
        </Frame>
      </Page>
    </Project>
  );
}
