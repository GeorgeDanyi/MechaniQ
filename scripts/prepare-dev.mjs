import { rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, "..");
const projectRootToken = `${projectRoot}/`;

function listStaleNextDevPids() {
  try {
    const output = execSync("ps -Ao pid=,command=", { encoding: "utf8" });
    return output
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line) => line.includes("next dev") && line.includes(projectRootToken))
      .map((line) => {
        const [pidToken] = line.split(/\s+/, 1);
        return Number(pidToken);
      })
      .filter((pid) => Number.isFinite(pid) && pid > 0 && pid !== process.pid);
  } catch {
    return [];
  }
}

function killPids(pids) {
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Ignore processes that ended between listing and kill.
    }
  }
}

function clearNextCache() {
  const nextDir = resolve(projectRoot, ".next");
  rmSync(nextDir, { recursive: true, force: true });
}

const stalePids = listStaleNextDevPids();
if (stalePids.length > 0) {
  killPids(stalePids);
  console.log(`[prepare-dev] Ukončeno starých next dev procesů: ${stalePids.join(", ")}`);
} else {
  console.log("[prepare-dev] Žádné staré next dev procesy nebyly nalezeny.");
}

clearNextCache();
console.log("[prepare-dev] Složka .next byla vyčištěna.");
