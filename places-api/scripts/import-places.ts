import { preparePlaces } from "./prepare-places";

async function main() {
  switch (process.argv[2]) {
    case "prepare":
      await preparePlaces();
      return;
    case "publish": {
      const { publishPlaces } = await import("./publish-places.js");
      await publishPlaces();
      return;
    }
    default:
      throw new Error("Use import:places prepare or import:places publish.");
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Places import failed.",
  );
  process.exitCode = 1;
});
