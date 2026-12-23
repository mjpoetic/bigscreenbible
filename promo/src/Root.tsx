import React from "react";
import { Composition } from "remotion";
import { Main15s } from "./Main15s";
import { VIDEO } from "./tokens";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Main15s"
        component={Main15s}
        durationInFrames={VIDEO.durationInFrames}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
        defaultProps={{ showSafeZones: false }}
      />
      <Composition
        id="Main15sWithSafeZones"
        component={Main15s}
        durationInFrames={VIDEO.durationInFrames}
        fps={VIDEO.fps}
        width={VIDEO.width}
        height={VIDEO.height}
        defaultProps={{ showSafeZones: true }}
      />
    </>
  );
};
