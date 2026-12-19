import { handle } from "./handler.ts";

function check(value: unknown, message: string) {
  if (!value) throw new Error(message);
}

Deno.test("Chapter audio validates input, keeps credentials server-side and selects the matching recording", async () => {
  const original = globalThis.fetch;
  const env = {
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"public"}',
    YOUVERSION_APP_KEY: "example-y",
    ESV_API_KEY: "example-e",
  };
  const previous = Object.keys(env).map((k) => [k, Deno.env.get(k)] as const);
  for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);
  const get = (version: string, ref = "John 4", key = "public") =>
    handle(
      new Request(
        "https://example.org/?" +
          new URLSearchParams({ version, ref, recording: "second" }),
        { headers: { apikey: key } },
      ),
    );
  let called = 0;
  let dramatized = false;
  let title = "Narration";
  try {
    globalThis.fetch = async (input, init) => {
      called++;
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      if (url.hostname === "api.esv.org") {
        check(
          headers.get("Authorization") === "Token example-e" &&
            init?.redirect === "manual",
          "Expected authenticated redirect",
        );
        return Response.redirect("https://cdn.example.org/voice.mp3");
      }
      check(
        headers.get("X-YVP-App-Key") === "example-y",
        "Expected provider key",
      );
      if (url.pathname.endsWith("audio-bibles")) {
        const item = {
          title,
          dramatized,
          coverage: "full",
          bible_ids: [111, 2692],
        };
        return Response.json({
          data: [{ ...item, id: "one", stable_id: "first" }, {
            ...item,
            id: "two",
            stable_id: "second",
          }],
        });
      }
      check(
        url.pathname.endsWith("/two/books/JHN/chapters/4"),
        "Expected fresh route id",
      );
      return Response.json({
        playback_sources: [{
          format: "mp3",
          url: "https://cdn.example.org/audio.mp3",
        }],
        timings: [{ passage_id: "JHN.4.1", start_ms: 1200 }, {
          passage_id: "JHN.3.2",
          start_ms: 5000,
        }],
      });
    };
    check((await get("NIV", "John 4", "bad")).status === 401, "Key validation");
    check((await get("KJV")).status === 400, "Unsupported edition");
    check((await get("ESV", "John 22")).status === 400, "Invalid chapter");
    check(called === 0, "No provider traffic for invalid requests");
    const niv = await (await get("NIV")).json();
    check(
      niv.selected === "second" && niv.recordings.length === 2 &&
        JSON.stringify(niv.timings) === "[[1,1.2]]",
      "Match narrator and convert times",
    );
    check(
      (await get("BSB")).status === 404,
      "Never label an unrelated voice as Barry Hays",
    );
    check(niv.hasSoundtrack === false, "Spoken recording keeps ambience");
    dramatized = true;
    check((await (await get("NIV")).json()).hasSoundtrack, "Dramatized NIV");
    dramatized = false;
    title = "Music Bible";
    check((await (await get("NASB2020")).json()).hasSoundtrack, "Music Bible");
    const esv = await (await get("ESV")).json();
    check(
      esv.url.endsWith("voice.mp3") && !esv.timings.length,
      "ESV recording",
    );
    check(
      !JSON.stringify([niv, esv]).includes("example-"),
      "Provider secrets omitted",
    );
    globalThis.fetch = async () => new Response(null, { status: 429 });
    check((await get("NIV")).status === 502, "Provider error");
  } finally {
    globalThis.fetch = original;
    for (const [k, v] of previous) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});
