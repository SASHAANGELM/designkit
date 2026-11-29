import { Frame, Page, Project, Stack, Text } from "@sashaangelm/designkit";
import orbit from "../assets/orbit.svg";
import "../styles/social.css";

const issue = {
  edition: "01",
  headline: ["Make room", "for ideas."],
  caption: "A field guide to designing in code",
};

function FieldNotesBadge({ standalone = false }: { standalone?: boolean }) {
  return (
    <Frame
      id="badge"
      name="Field Notes badge"
      width={264}
      height={56}
      className={
        standalone ? "launch-badge launch-badge--standalone" : "launch-badge"
      }
    >
      <Text>FIELD NOTES</Text>
    </Frame>
  );
}

function LaunchArtwork({
  format = "square",
}: {
  format?: "square" | "story" | "wide";
}) {
  return (
    <Stack
      className={`launch-card launch-card--${format}`}
      justify="space-between"
    >
      <Stack direction="horizontal" align="center" justify="space-between">
        <FieldNotesBadge />
        <Text className="launch-edition">VOL. {issue.edition}</Text>
      </Stack>
      <img className="launch-orbit" src={orbit} alt="" />
      <Stack gap={16}>
        <h1>
          {issue.headline[0]}
          <br />
          {issue.headline[1]}
        </h1>
        <Text className="launch-caption">{issue.caption}</Text>
      </Stack>
    </Stack>
  );
}

export default function FieldNotesProject() {
  return (
    <Project id="field-notes" name="Field Notes">
      <Page id="social" name="Social Media">
        <Frame id="launch" name="Launch post" width={1080} height={1080}>
          <LaunchArtwork />
        </Frame>
        <Frame id="story" name="Launch story" width={1080} height={1920}>
          <LaunchArtwork format="story" />
        </Frame>
      </Page>
      <Page id="editorial" name="Editorial">
        <Frame
          id="newsletter"
          name="Newsletter banner"
          width={1200}
          height={630}
        >
          <LaunchArtwork format="wide" />
        </Frame>
        <Frame id="masthead" name="Issue masthead" width={1440} height={540}>
          <LaunchArtwork format="wide" />
        </Frame>
        <FieldNotesBadge standalone />
      </Page>
    </Project>
  );
}
