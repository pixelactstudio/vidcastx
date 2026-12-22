import {
  VidcastxChapterChangeEvent,
  VidcastxErrorEvent,
  VidcastxLiveStateEvent,
  VidcastxPlayerElement,
} from "../index";

const FIELDS = ["api", "public", "signed", "token", "live"] as const;
const LOGGED_EVENTS = [
  "play",
  "pause",
  "ended",
  "chapterchange",
  "livestatechange",
  "menuaction",
  "resumechoice",
  "error",
] as const;

interface Players {
  public: VidcastxPlayerElement;
  signed: VidcastxPlayerElement;
  live: VidcastxPlayerElement;
  compact: VidcastxPlayerElement;
  small: VidcastxPlayerElement;
}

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
      if (event instanceof VidcastxLiveStateEvent) detail = event.state;
      line.textContent = `${new Date().toLocaleTimeString()} ${type} ${detail}`;
      log.prepend(line);
    });
  }
}

function load(form: HTMLFormElement, players: Players): void {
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

  for (const player of [players.public, players.compact, players.small]) {
    player.apiUrl = value("api");
    player.playbackId = value("public");
  }
  players.signed.apiUrl = value("api");
  players.signed.token = value("token");
  players.signed.playbackId = value("signed");
  players.live.apiUrl = value("api");
  players.live.playbackId = value("live");
}

function main(): void {
  const form = byId("settings", HTMLFormElement);
  const players: Players = {
    public: byId("public-player", VidcastxPlayerElement),
    signed: byId("signed-player", VidcastxPlayerElement),
    live: byId("live-player", VidcastxPlayerElement),
    compact: byId("compact-player", VidcastxPlayerElement),
    small: byId("small-player", VidcastxPlayerElement),
  };

  const params = new URLSearchParams(location.search);
  for (const field of FIELDS) {
    const input = form.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.value = params.get(field) ?? "";
  }

  logEvents(players.public, byId("public-log", HTMLOListElement));
  logEvents(players.signed, byId("signed-log", HTMLOListElement));
  logEvents(players.live, byId("live-log", HTMLOListElement));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    load(form, players);
  });
  if (params.has("api")) load(form, players);
}

main();
