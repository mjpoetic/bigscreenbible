export type YouVersionTranslationCode =
  | "ESV"
  | "AMP"
  | "NIRV"
  | "NIV"
  | "NASB2020"
  | "NASB1995"
  | "NVIES"
  | "NBLA"
  | "LBLA"
  | "NVIPT"
  | "NBVP"
  | "LSG"
  | "BDS"
  | "TLAB"
  | "ASD"
  | "HFA"
  | "DELUT"
  | "ELB71"
  | "ELBBK"
  | "DEUELO"
  | "DEUTKW"
  | "TSI";

export type YouVersionBibleSummary = {
  id?: number | string;
  abbreviation?: string;
  localized_abbreviation?: string;
  title?: string;
  localized_title?: string;
  copyright?: string;
  info?: string;
  publisher_url?: string;
  youversion_deep_link?: string;
};

export const supportedYouVersionTranslations: YouVersionTranslationCode[] = [
  "TLAB",
  "ASD",
  "HFA",
  "DELUT",
  "ELB71",
  "ELBBK",
  "DEUELO",
  "DEUTKW",
  "TSI",
  "NVIES",
  "NBLA",
  "LBLA",
  "NVIPT",
  "NBVP",
  "LSG",
  "BDS",
  "ESV",
  "AMP",
  "NIRV",
  "NIV",
  "NASB2020",
  "NASB1995",
];

export const fallbackYouVersionTranslationNames: Record<
  YouVersionTranslationCode,
  string
> = {
  TLAB: "Ang Biblia",
  ASD: "Ang Salita ng Diyos",
  HFA: "Hoffnung für alle",
  DELUT: "Lutherbibel 1912",
  ELB71: "Elberfelder 1871",
  ELBBK: "Elberfelder Übersetzung (bibelkommentare.de)",
  DEUELO: "Darby Unrevidierte Elberfelder",
  DEUTKW: "Textbibel von Kautzsch und Weizsäcker",
  TSI: "Terjemahan Sederhana Indonesia",
  NVIES: "Nueva Versión Internacional 2025",
  NBLA: "Nueva Biblia de las Américas",
  LBLA: "La Biblia de las Américas",
  NVIPT: "Nova Versão Internacional",
  NBVP: "Nova Bíblia Viva",
  LSG: "Louis Segond 1910",
  BDS: "La Bible du Semeur",
  ESV: "English Standard Version",
  NIV: "New International Version 2011",
  NASB1995: "New American Standard Bible 1995",
  NASB2020: "New American Standard Bible 2020",
  AMP: "Amplified Bible",
  NIRV: "New International Reader's Version",
};

function normalizedLabel(value: unknown) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const pinnedEditionIds: Partial<Record<YouVersionTranslationCode, number>> = {
  ASD: 1264,
  TLAB: 177,
  DELUT: 51,
  DEUELO: 57,
  ELB71: 58,
  ELBBK: 2351,
  HFA: 73,
  DEUTKW: 2200,
  TSI: 320,
  NVIES: 128,
  NBLA: 103,
  LBLA: 89,
  NVIPT: 129,
  NBVP: 1966,
  LSG: 93,
  BDS: 21,
  NIV: 111,
  NASB1995: 100,
  NASB2020: 2692,
};

export function matchesYouVersionTranslation(
  bible: YouVersionBibleSummary,
  code: YouVersionTranslationCode,
) {
  // The two NVI languages and multiple Spanish revisions share abbreviations.
  const pinned = pinnedEditionIds[code];
  if (pinned) return String(bible.id) === String(pinned);

  const abbreviation = normalizedLabel(
    bible.localized_abbreviation || bible.abbreviation,
  );
  const title = normalizedLabel(bible.localized_title || bible.title);

  if (code === "ESV") return abbreviation === "ESV";

  if (code === "AMP") {
    return (
      abbreviation === "AMP" ||
      (title.includes("AMPLIFIEDBIBLE") && !title.includes("CLASSIC"))
    );
  }
  if (code === "NIRV") {
    return (
      abbreviation === "NIRV" ||
      title.includes("NEWINTERNATIONALREADERSVERSION")
    );
  }
  return false;
}
