import { useState } from "react";
import { defineFrame, definePage, Frame, Stack, Text } from "designkit";
import orbit from "../assets/orbit.svg";
import "../styles/social.css";

function LaunchArtwork() {
  const [edition] = useState("01");

  return (
    <Stack className="launch-card" justify="space-between">
      <Stack direction="horizontal" align="center" justify="space-between">
        <Frame
          id="badge"
          name="Field notes badge"
          width={264}
          height={56}
          className="launch-badge"
        >
          <Text>FIELD NOTES</Text>
        </Frame>
        <Text className="launch-edition">VOL. {edition}</Text>
      </Stack>
      <img className="launch-orbit" src={orbit} alt="" />
      <Stack gap={16}>
        <h1>
          Make room
          <br />
          for ideas.
        </h1>
        <Text className="launch-caption">
          A field guide to designing in code
        </Text>
      </Stack>
    </Stack>
  );
}

const launch = defineFrame({
  id: "launch",
  name: "Launch post",
  width: 1080,
  height: 1080,
  render: LaunchArtwork,
});

export default definePage({
  id: "social",
  name: "Social Media",
  frames: [launch],
});
