import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawVersionCode = process.argv[2]?.trim();
const project = process.argv[3];

if (!rawVersionCode || !/^[1-9]\d*$/.test(rawVersionCode)) {
  throw new Error('Android version code must be a positive whole number.');
}

const versionCode = Number(rawVersionCode);
if (!Number.isSafeInteger(versionCode) || versionCode > 2_100_000_000) {
  throw new Error('Android version code is outside the supported integer range.');
}

if (project !== 'expo' && project !== 'capacitor') {
  throw new Error('Choose the expo or capacitor Android project.');
}

const relativePaths =
  project === 'expo'
    ? ['mobile/android/app/build.gradle']
    : ['capacitor/android/app/build.gradle'];

if (project === 'expo') {
  const appJsonPath = path.join(repositoryRoot, 'mobile', 'app.json');
  const appJson = JSON.parse(await readFile(appJsonPath, 'utf8'));
  if (!appJson.expo?.android) {
    throw new Error('Expo Android configuration is missing from mobile/app.json.');
  }
  appJson.expo.android.versionCode = versionCode;
  await writeFile(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`);
}

for (const relativePath of relativePaths) {
  const gradlePath = path.join(repositoryRoot, relativePath);
  const source = await readFile(gradlePath, 'utf8');
  const matches = source.match(/^([ \t]*versionCode[ \t]+)\d+([ \t]*)$/gm) ?? [];
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one versionCode in ${relativePath}, found ${matches.length}.`);
  }
  const updated = source.replace(
    /^([ \t]*versionCode[ \t]+)\d+([ \t]*)$/m,
    `$1${versionCode}$2`,
  );
  await writeFile(gradlePath, updated);
}

console.log(`Set Android version code to ${versionCode} for ${project}.`);
