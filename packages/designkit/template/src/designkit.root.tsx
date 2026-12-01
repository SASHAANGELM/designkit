import { Frame, Page, Project, Root, Variant } from "@sashaangelm/designkit";

export default function App() {
  return (
    <Root>
      <Project id="workspace" name="My designs">
        <Page id="main" name="Main">
          <Frame
            id="blank"
            name="Blank frame"
            width={1080}
            height={1080}
            background="#fff"
          >
            <Variant id="original" name="Original" />
          </Frame>
        </Page>
      </Project>
    </Root>
  );
}
