import { Frame, Page, Project, Root } from "@sashaangelm/designkit";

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
          />
        </Page>
      </Project>
    </Root>
  );
}
