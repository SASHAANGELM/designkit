import { Frame, Page, Project, Root, Variant } from "@sashaangelm/designkit";

const destinations = ["Overview", "Activity", "Members", "Settings"];

function Screen({ title }: { title: string }) {
  return (
    <div style={{ padding: 40, color: "#211939", fontFamily: "system-ui" }}>
      <div style={{ color: "#6046bf", fontWeight: 700 }}>Northstar</div>
      <h1 style={{ fontSize: 40, marginBlock: "32px 12px" }}>{title}</h1>
      <div
        style={{
          width: "70%",
          height: 8,
          borderRadius: 4,
          background: "#dbd1ff",
        }}
      />
    </div>
  );
}

function Destination({ name }: { name: string }) {
  return (
    <Frame
      id={name.toLowerCase()}
      name={name}
      width={560}
      height={280}
      background="#f7f5ff"
    >
      <Screen title={name} />
    </Frame>
  );
}

export default function App() {
  return (
    <Root>
      <Project id="northstar" name="Northstar">
        <Page
          id="product"
          name="Product flows"
          relationships={[
            { kind: "flow", from: "login", to: "dashboard" },
            ...destinations.map((name) => ({
              kind: "flow" as const,
              from: "dashboard",
              to: name.toLowerCase(),
            })),
            { kind: "sibling", from: "login", to: "login-sso" },
          ]}
        >
          <Frame
            id="login"
            name="Login"
            width={560}
            height={280}
            background="#f7f5ff"
            x={1100}
            y={640}
          >
            <Screen title="Welcome back" />
          </Frame>
          <Frame
            id="login-sso"
            name="Login · SSO"
            width={560}
            height={280}
            background="#f0f8f5"
          >
            <Screen title="Company sign-in" />
          </Frame>
          <Frame
            id="dashboard"
            name="Dashboard"
            width={560}
            height={280}
            background="#f7f5ff"
          >
            <Variant id="original" name="Original">
              <Screen title="Workspace dashboard" />
            </Variant>
          </Frame>
          {destinations.map((name) => (
            <Destination key={name} name={name} />
          ))}
        </Page>
        <Page id="archive" name="Archive">
          <Destination name="Archive" />
        </Page>
      </Project>
    </Root>
  );
}
