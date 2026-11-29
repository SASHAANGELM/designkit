import { Frame, Page, Project, Root, Stack } from "@sashaangelm/designkit";
import SocialPage from "./designs/social.design.js";

export default function App() {
  return (
    <Root>
      <Project id="field-notes" name="Field Notes">
        <SocialPage />
      </Project>
      <Project id="studio" name="Studio Graphics">
        <Page id="announcements" name="Announcements">
          <Frame
            id="banner"
            name="Newsletter banner"
            width={1200}
            height={630}
            background="#132b24"
          >
            <Stack
              padding={72}
              style={{ color: "#e9ffc2", font: "700 96px system-ui" }}
            >
              Our next issue is out.
            </Stack>
          </Frame>
          <Frame
            id="banner2"
            name="Newsletter banner"
            width={1200}
            height={630}
            background="#132b24"
          >
            <Stack
              padding={72}
              style={{ color: "#e9ffc2", font: "700 96px system-ui" }}
            >
              Our next issue is out.
            </Stack>
          </Frame>
        </Page>
      </Project>
    </Root>
  );
}
