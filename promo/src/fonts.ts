import { continueRender, delayRender, staticFile } from "remotion";

let fontsPromise: Promise<void> | null = null;

const fontSpecs: Array<{
  family: string;
  file: string;
  weight: string;
  style?: string;
}> = [
  { family: "Cinzel", file: "fonts/cinzel-900-latin.woff2", weight: "900" },
  { family: "Inter", file: "fonts/inter-400.ttf", weight: "400" },
  { family: "Inter", file: "fonts/inter-500.ttf", weight: "500" },
  { family: "Inter", file: "fonts/inter-600.ttf", weight: "600" },
  { family: "Inter", file: "fonts/inter-700.ttf", weight: "700" },
  { family: "Literata", file: "fonts/literata-400.ttf", weight: "400" },
  { family: "Literata", file: "fonts/literata-600.ttf", weight: "600" },
  { family: "Literata", file: "fonts/literata-700.ttf", weight: "700" },
];

export function loadBrandFonts(): void {
  if (typeof window === "undefined" || typeof FontFace === "undefined") {
    return;
  }
  if (fontsPromise) {
    return;
  }

  const handle = delayRender("Loading Big Screen Bible brand fonts");
  fontsPromise = Promise.all(
    fontSpecs.map(async ({ family, file, weight, style = "normal" }) => {
      const face = new FontFace(family, `url(${staticFile(file)})`, {
        weight,
        style,
      });
      const loaded = await face.load();
      document.fonts.add(loaded);
    }),
  )
    .then(() => document.fonts.ready)
    .then(() => {
      continueRender(handle);
    })
    .catch((err) => {
      console.error("Failed to load brand fonts:", err);
      continueRender(handle);
    });
}
