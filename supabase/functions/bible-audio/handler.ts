// Only canonical chapters and approved editions may reach the two providers.
const books = new Map<string, [string, number]>([
  ["Genesis", ["GEN", 50]],
  ["Exodus", ["EXO", 40]],
  ["Leviticus", ["LEV", 27]],
  ["Numbers", ["NUM", 36]],
  ["Deuteronomy", ["DEU", 34]],
  ["Joshua", ["JOS", 24]],
  ["Judges", ["JDG", 21]],
  ["Ruth", ["RUT", 4]],
  ["1 Samuel", ["1SA", 31]],
  ["2 Samuel", ["2SA", 24]],
  ["1 Kings", ["1KI", 22]],
  ["2 Kings", ["2KI", 25]],
  ["1 Chronicles", ["1CH", 29]],
  ["2 Chronicles", ["2CH", 36]],
  ["Ezra", ["EZR", 10]],
  ["Nehemiah", ["NEH", 13]],
  ["Esther", ["EST", 10]],
  ["Job", ["JOB", 42]],
  ["Psalm", ["PSA", 150]],
  ["Proverbs", ["PRO", 31]],
  ["Ecclesiastes", ["ECC", 12]],
  ["Song of Songs", ["SNG", 8]],
  ["Isaiah", ["ISA", 66]],
  ["Jeremiah", ["JER", 52]],
  ["Lamentations", ["LAM", 5]],
  ["Ezekiel", ["EZK", 48]],
  ["Daniel", ["DAN", 12]],
  ["Hosea", ["HOS", 14]],
  ["Joel", ["JOL", 3]],
  ["Amos", ["AMO", 9]],
  ["Obadiah", ["OBA", 1]],
  ["Jonah", ["JON", 4]],
  ["Micah", ["MIC", 7]],
  ["Nahum", ["NAM", 3]],
  ["Habakkuk", ["HAB", 3]],
  ["Zephaniah", ["ZEP", 3]],
  ["Haggai", ["HAG", 2]],
  ["Zechariah", ["ZEC", 14]],
  ["Malachi", ["MAL", 4]],
  ["Matthew", ["MAT", 28]],
  ["Mark", ["MRK", 16]],
  ["Luke", ["LUK", 24]],
  ["John", ["JHN", 21]],
  ["Acts", ["ACT", 28]],
  ["Romans", ["ROM", 16]],
  ["1 Corinthians", ["1CO", 16]],
  ["2 Corinthians", ["2CO", 13]],
  ["Galatians", ["GAL", 6]],
  ["Ephesians", ["EPH", 6]],
  ["Philippians", ["PHP", 4]],
  ["Colossians", ["COL", 4]],
  ["1 Thessalonians", ["1TH", 5]],
  ["2 Thessalonians", ["2TH", 3]],
  ["1 Timothy", ["1TI", 6]],
  ["2 Timothy", ["2TI", 4]],
  ["Titus", ["TIT", 3]],
  ["Philemon", ["PHM", 1]],
  ["Hebrews", ["HEB", 13]],
  ["James", ["JAS", 5]],
  ["1 Peter", ["1PE", 5]],
  ["2 Peter", ["2PE", 3]],
  ["1 John", ["1JN", 5]],
  ["2 John", ["2JN", 1]],
  ["3 John", ["3JN", 1]],
  ["Jude", ["JUD", 1]],
  ["Revelation", ["REV", 22]],
]);
const ids = new Map([["NIV", 111], ["NASB1995", 100], ["NASB2020", 2692], [
  "BSB",
  3034,
]]);
const international = new Map([
  ["NVIES", 128],
  ["NBLA", 103],
  ["LBLA", 89],
  ["NVIPT", 129],
  ["BDS", 21],
  ["LSG", 93],
  ["ASD", 1264],
  ["HFA", 73],
  ["DELUT", 51],
  ["TSI", 320],
]);
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "private, no-store",
};
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });
type Recording = {
  id: string;
  stable_id: string;
  bible_ids: number[];
  title: string;
  copyright?: string;
  coverage: string;
  dramatized: boolean;
};

function streetlights(r: Recording) {
  return /street\s*lights/i.test(r.title + " " + (r.copyright || ""));
}

function soundtrack(r: Recording) {
  return r.dramatized === true || streetlights(r) ||
    /music bible|\bdrama(?:tized|tised|tizado|tizada)?\b|with music|con música|com música|avec musique|mit musik|dengan musik/i
      .test(r.title);
}

function name(recording: Recording) {
  const { title, copyright, dramatized } = recording;
  if (streetlights(recording)) return "Streetlights Español";
  if (title === "Bahasa" && dramatized) return "Bahasa · Dramatized";
  if (copyright?.includes("Max McLean")) {
    return dramatized ? "Max McLean · Dramatized" : "Max McLean";
  }
  if (copyright?.includes("Dale McConachie")) return "Dale McConachie";
  if (title.includes("South Asian")) return "South Asian · Anglicised";
  if (title.includes("Anglicised")) return "Anglicised edition";
  if (title.includes("Synthetic Voice")) return "American male · Synthetic";
  if (title === "New American Standard Bible - NASB") {
    return "NASB 2020 · Spoken";
  }
  return title;
}
async function youVersion(path: string) {
  const key = Deno.env.get("YOUVERSION_APP_KEY");
  if (!key) throw new Error();
  const res = await fetch("https://api.youversion.com/v1/audio-bibles" + path, {
    headers: { "X-YVP-App-Key": key, Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (path.startsWith("/") && [403, 404].includes(res.status)) return {};
  if (res.status === 204) return { data: [] };
  if (!res.ok) throw new Error();
  return res.json();
}
async function catalog(id: number, partial: boolean) {
  const records: Recording[] = [];
  let token = "";
  let pages = 0;
  do {
    const params = new URLSearchParams({ bible_id: String(id) });
    if (token) params.set("page_token", token);
    const result = await youVersion("?" + params);
    records.push(
      ...result.data.filter((item: Recording) =>
        item.bible_ids.includes(id) && (partial || item.coverage === "full") &&
        item.stable_id
      ),
    );
    token = result.next_page_token;
    pages++;
  } while (token && pages < 10);
  return records;
}

export async function handle(req: Request) {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "GET") return reply({ error: "GET required" }, 405);
  const keys = Object.values(
    JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}"),
  );
  const apikey = req.headers.get("apikey");
  if (!apikey || !keys.includes(apikey)) {
    return reply({ error: "Invalid application key" }, 401);
  }
  const query = new URL(req.url).searchParams;
  const version = query.get("version") || "";
  const ref = query.get("ref") || "";
  const match = /^(.+) ([1-9]\d{0,2})$/.exec(ref);
  const book = match && books.get(match[1]);
  if (!match || !book || Number(match[2]) > book[1]) {
    return reply({ error: "Invalid chapter" }, 400);
  }
  try {
    if (version === "ESV") {
      const key = Deno.env.get("ESV_API_KEY");
      if (!key) throw new Error();
      const res = await fetch(
        "https://api.esv.org/v3/passage/audio/?q=" + encodeURIComponent(ref),
        {
          redirect: "manual",
          headers: { Authorization: "Token " + key },
          signal: AbortSignal.timeout(10000),
        },
      );
      const url = res.headers.get("location");
      await res.body?.cancel();
      if (
        res.status < 300 || res.status >= 400 || !url?.startsWith("https://")
      ) throw new Error();
      return reply({
        url,
        credit: "ESV® · © Crossway. Used by permission.",
        timings: [],
      });
    }
    const partial = international.has(version);
    const id = international.get(version) ?? ids.get(version);
    if (!id) return reply({ error: "Unsupported edition" }, 400);
    // YouVersion issues transient route IDs. Only stable IDs leave the server.
    let records = await catalog(id, partial);
    const load = (r: Recording) =>
      youVersion(
        "/" + encodeURIComponent(r.id) + "/books/" + book[0] + "/chapters/" +
          match[2],
      );
    const mp3 = (
      chapter: { playback_sources?: { format: string; url: string }[] },
    ) =>
      chapter.playback_sources?.find((s) =>
        s.format === "mp3" && s.url?.startsWith("https://")
      )?.url;
    // Partial editions can have different narrators for each chapter.
    const chapters = new Map();
    if (partial) {
      await Promise.all(records.map(async (r) => {
        const chapter = await load(r);
        if (mp3(chapter)) chapters.set(r, chapter);
      }));
      records = records.filter((r) => chapters.has(r));
      if (query.get("availability") === "1") {
        return reply({ available: records.length > 0 });
      }
    }
    const requested = query.get("recording");
    const record = version === "BSB"
      ? records.find((r) => r.copyright?.includes("Barry Hays"))
      : records.find((r) => r.stable_id === requested) || records[0];
    if (!record) return reply({ error: "Recording unavailable" }, 404);
    const chapter = chapters.get(record) ?? await load(record);
    const url = mp3(chapter);
    if (!url?.startsWith("https://")) throw new Error();
    const timings = (chapter.timings || []).flatMap(
      (v: { passage_id: string; start_ms: number }) => {
        const [code, ch, n] = v.passage_id.split(".");
        return code === book[0] && ch === match[2] && Number(n) > 0 &&
            Number.isFinite(v.start_ms)
          ? [[Number(n), v.start_ms / 1000]]
          : [];
      },
    );
    return reply({
      url,
      timings,
      selected: record.stable_id,
      hasSoundtrack: soundtrack(record),
      credit: record.copyright || record.title,
      recordings: records.map((r) => ({ value: r.stable_id, label: name(r) })),
    });
  } catch {
    return reply({ error: "Chapter audio unavailable" }, 502);
  }
}
