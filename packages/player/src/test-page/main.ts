import { VidcastxChapterChangeEvent, VidcastxErrorEvent, VidcastxPlayerElement } from "../index";

const FIELDS = ["api", "public", "signed", "token"] as const;
const LOGGED_EVENTS = ["play", "pause", "ended", "chapterchange", "error"] as const;

function byId<T extends Element>(id: string, type: new () => T): T {
  const element = document.querySelector(`#${id}`);
  if (!(element instanceof type)) throw new TypeError(`#${id} is missing from the test page`);
  return element;
}

/** Writes each event the player fires to the list under it (`timeupdate` is left out: it fires several times a second). */
function logEvents(player: VidcastxPlayerElement, log: HTMLOListElement): void {
  for (const type of LOGGED_EVENTS) {
    player.addEventListener(type, (event) => {
      const line = document.createElement("li");
      let detail = "";
      if (event instanceof VidcastxChapterChangeEvent) detail = event.chapter?.title ?? "(no chapter)";
      if (event instanceof VidcastxErrorEvent) detail = `${event.code}: ${event.message}`;
      line.textContent = `${new Date().toLocaleTimeString()} ${type} ${detail}`;
      log.prepend(line);
    });
  }
}

function load(form: HTMLFormElement, publicPlayer: VidcastxPlayerElement, signedPlayer: VidcastxPlayerElement): void {
  const data = new FormData(form);
  const value = (name: string): string | null => {
    const entry = data.get(name);
    return typeof entry === "string" && entry.trim() !== "" ? entry.trim() : null;
  };

  const query = new URLSearchParams();
  for (const field of FIELDS) {
    const entry = value(field);
    if (entry) query.set(field, entry);
  }
  history.replaceState(null, "", `?${query.toString()}`);

  publicPlayer.apiUrl = value("api");
  publicPlayer.playbackId = value("public");
  signedPlayer.apiUrl = value("api");
  signedPlayer.token = value("token");
  signedPlayer.playbackId = value("signed");
}

function main(): void {
  const form = byId("settings", HTMLFormElement);
  const publicPlayer = byId("public-player", VidcastxPlayerElement);
  const signedPlayer = byId("signed-player", VidcastxPlayerElement);

  const params = new URLSearchParams(location.search);
  for (const field of FIELDS) {
    const input = form.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.value = params.get(field) ?? "";
  }

  logEvents(publicPlayer, byId("public-log", HTMLOListElement));
  logEvents(signedPlayer, byId("signed-log", HTMLOListElement));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    load(form, publicPlayer, signedPlayer);
  });
  if (params.has("api")) load(form, publicPlayer, signedPlayer);
}

main();
