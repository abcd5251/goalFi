import type { CSSProperties } from "react";

// The single frame's fill: a radial gradient (stops 60.1% / 80.0% / 100%) centred 817.5px down
// the 875px frame, radii 1170x807.5 (the Figma matrix is radius/10 on r=10), so the top edge
// is the lightest (#13283f) and it fades to #071019 by mid-screen.
export const SINGLE_BG_STYLE: CSSProperties = {
  background:
    "radial-gradient(ellipse 1170.4px 807.5px at 50% 817.5px, #071019 60.096%, #0d1c2c 80.048%, #13283f 100%), #071019",
};
