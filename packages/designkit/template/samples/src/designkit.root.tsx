import { Root } from "@sashaangelm/designkit";
import FieldNotesProject from "./designs/social.design.js";
import SignalRoomProject from "./designs/signal-room.design.js";
import SwitchbackProject from "./designs/switchback.design.js";

export default function App() {
  return (
    <Root>
      <FieldNotesProject />
      <SignalRoomProject />
      <SwitchbackProject />
    </Root>
  );
}
