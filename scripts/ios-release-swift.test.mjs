import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const temp = mkdtempSync(path.join(tmpdir(), "bsb-release-"));
try {
  for (const [source, test] of [["BSBReleasePlugin", "ios-release"], ["ShortcutScripture", "shortcut-scripture"]]) {
    const binary = path.join(temp, test);
    execFileSync("swiftc", [`ios/App/App/${source}.swift`, `scripts/${test}.test.swift`, "-o", binary], { stdio: "inherit" });
    execFileSync(binary, { stdio: "inherit" });
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
