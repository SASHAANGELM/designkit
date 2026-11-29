import { Frame, Page, Project } from "@sashaangelm/designkit";
import "../styles/signal-room.css";

const session = {
  name: "After the static.",
  edition: "Session 04",
  date: "14 Nov",
  time: "19:30",
  venue: "Room 02",
};

function SessionStamp() {
  return (
    <Frame id="stamp" name="Session stamp" className="signal-stamp">
      <span>{session.edition}</span>
      <strong>{session.date}</strong>
    </Frame>
  );
}

function SignalArtwork({
  heading,
  caption,
}: {
  heading: string;
  caption: string;
}) {
  return (
    <div className="signal-artwork">
      <div className="signal-spectrum" aria-hidden="true" />
      <header>
        <span>Signal Room</span>
        <SessionStamp />
      </header>
      <div className="signal-copy">
        <p>{caption}</p>
        <h1>{heading}</h1>
        <p>
          {session.time} / {session.venue}
        </p>
      </div>
    </div>
  );
}

export default function SignalRoomProject() {
  return (
    <Project id="studio" name="Signal Room">
      <Page id="announcements" name="Announcements">
        <Frame
          id="banner"
          name="Event banner"
          width={1200}
          height={630}
          className="signal-frame"
        >
          <SignalArtwork
            heading={session.name}
            caption="An evening of live sound"
          />
        </Frame>
        <Frame
          id="poster"
          name="Event poster"
          width={900}
          height={1200}
          className="signal-frame signal-frame--tall"
        >
          <SignalArtwork
            heading={session.name}
            caption="An evening of live sound"
          />
        </Frame>
      </Page>
      <Page id="event-kit" name="Event Kit">
        <Frame
          id="ticket"
          name="Admission ticket"
          width={1000}
          height={450}
          className="signal-frame"
        >
          <SignalArtwork heading="Admit one." caption={session.name} />
        </Frame>
        <Frame
          id="doors"
          name="Door sign"
          width={800}
          height={1000}
          className="signal-frame signal-frame--tall"
        >
          <SignalArtwork heading="Doors open." caption={session.name} />
        </Frame>
      </Page>
    </Project>
  );
}
