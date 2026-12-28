import { readFileSync } from "node:fs";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

const { version } = readJson("package.json");
const lockVersion = readJson("package-lock.json").version;
const manifest = readJson("manifest.json");
const errors = [];

if (lockVersion !== version) {
	errors.push(`package-lock.json has version ${lockVersion}, package.json has ${version}`);
}

// version-bump.mjs leaves manifest.json untouched for pre-releases, so it
// intentionally lags behind package.json on the beta channel.
if (!version.includes("-") && manifest.version !== version) {
	errors.push(`manifest.json has version ${manifest.version}, package.json has ${version}`);
}

if (errors.length > 0) {
	errors.forEach((error) => console.error(`Version mismatch: ${error}`));
	process.exit(1);
}

console.log(`Versions are consistent (${version}).`);
